import "server-only";
import { getDb, jsonParam, one } from "@/server/db";
import { sweepAllSessions } from "./calls";
import { expireStalePresence } from "./presence";
import { reconcilePayments } from "./payments";
import { releaseHeldEarnings, runPayouts } from "./earnings";
import { resolveReservations, sendReservationReminders } from "./reservations";
import { purgeOldRateLimits } from "./rate-limit";

export type JobName = "reconcile" | "payouts";

/**
 * Background jobs, triggered by Vercel Cron / Supabase Cron via authenticated HTTP calls.
 * Each run is logged in scheduled_jobs. A Postgres advisory lock prevents overlapping runs.
 */
export async function runJob(name: JobName): Promise<Record<string, unknown>> {
  const db = await getDb();
  const lock = await one<{ ok: boolean }>(db, "select pg_try_advisory_lock(hashtext($1)) as ok", [`talkroom-job:${name}`]);
  if (!lock.ok) {
    await db.query("insert into public.scheduled_jobs (job_name, status, finished_at, result) values ($1, 'skipped', now(), '{\"reason\":\"locked\"}'::jsonb)", [name]);
    return { skipped: true };
  }
  const run = await one<{ id: string }>(db, "insert into public.scheduled_jobs (job_name) values ($1) returning id", [name]);
  try {
    let result: Record<string, unknown>;
    if (name === "reconcile") {
      result = {
        sessionsSwept: await sweepAllSessions(),
        presenceExpired: await expireStalePresence(),
        payments: await reconcilePayments(),
        reminders: await sendReservationReminders(),
        reservations: await resolveReservations(),
        rateLimitRowsPurged: await purgeOldRateLimits(),
      };
    } else {
      result = { released: await releaseHeldEarnings(), payouts: await runPayouts() };
    }
    await db.query("update public.scheduled_jobs set status = 'succeeded', finished_at = now(), result = $2::jsonb where id = $1", [run.id, jsonParam(result)]);
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 500) : "job failed";
    await db.query("update public.scheduled_jobs set status = 'failed', finished_at = now(), error = $2 where id = $1", [run.id, message]);
    throw e;
  } finally {
    await db.query("select pg_advisory_unlock(hashtext($1))", [`talkroom-job:${name}`]);
  }
}

export async function listJobRuns(limit = 30) {
  const db = await getDb();
  return db.query<{ id: string; job_name: string; status: string; started_at: Date; finished_at: Date | null; result: Record<string, unknown>; error: string | null }>(
    "select id, job_name, status, started_at, finished_at, result, error from public.scheduled_jobs order by started_at desc limit $1",
    [limit],
  );
}
