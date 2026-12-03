import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, jsonParam, maybeOne, one } from "@/server/db";
import { getServiceStatus } from "@/server/env";
import { sweepAllSessions } from "./calls";
import { expireStalePresence } from "./presence";
import { reconcilePayments, retryPendingReversals } from "./payments";
import { reconcilePayouts, releaseHeldEarnings, runPayouts } from "./earnings";
import { resolveReservations, sendReservationReminders } from "./reservations";
import { purgeOldRateLimits } from "./rate-limit";
import { purgeExpiredIdentityImages } from "./identity";
import { purgeClosedReportEvidence } from "./reports";
import { notifyStaff } from "./notifications";

export type JobName = "reconcile" | "payouts";

/** Upper bound for one run. A crashed run frees itself when its lease expires. */
const LEASE_SECONDS: Record<JobName, number> = { reconcile: 180, payouts: 600 };
/** Finished runs older than this are removed (reconcile runs every minute). */
const KEEP_RUNS_DAYS = 14;

/**
 * Lease row instead of pg_advisory_lock: behind the Supabase transaction pooler, lock and unlock can
 * run on different backends, which would leave a session-level lock held forever and stop the job.
 */
async function acquireLease(name: JobName, holder: string): Promise<boolean> {
  const db = await getDb();
  const row = await maybeOne<{ name: string }>(
    db,
    `insert into public.job_locks (name, holder, locked_until) values ($1, $2, now() + make_interval(secs => $3))
     on conflict (name) do update set holder = excluded.holder, locked_until = excluded.locked_until
       where public.job_locks.locked_until < now()
     returning name`,
    [name, holder, LEASE_SECONDS[name]],
  );
  return row !== null;
}

async function releaseLease(name: JobName, holder: string): Promise<void> {
  const db = await getDb();
  await db.query("delete from public.job_locks where name = $1 and holder = $2", [name, holder]);
}

type StepResult = { value: unknown } | { error: string };

async function step(fn: () => Promise<unknown>): Promise<StepResult> {
  try {
    return { value: await fn() };
  } catch (e) {
    return { error: e instanceof Error ? e.message.slice(0, 300) : "failed" };
  }
}

/**
 * Background jobs. Started by the in-process scheduler (src/instrumentation.ts) and / or by an external
 * cron calling /api/jobs/*. Runs are logged in scheduled_jobs and never overlap. Every step is isolated:
 * e.g. missing Stripe keys must not stop reservation reminders or presence expiry.
 */
export async function runJob(name: JobName): Promise<Record<string, unknown>> {
  const db = await getDb();
  const holder = randomUUID();
  if (!(await acquireLease(name, holder))) return { skipped: true };
  try {
    const run = await one<{ id: string }>(db, "insert into public.scheduled_jobs (job_name) values ($1) returning id", [name]);
    const paymentsState = getServiceStatus().payments;
    const paymentsReady = paymentsState === "ok" || paymentsState === "demo";
    const steps: Record<string, () => Promise<unknown>> =
      name === "reconcile"
        ? {
            sessionsSwept: sweepAllSessions,
            presenceExpired: expireStalePresence,
            ...(paymentsReady ? { payments: reconcilePayments, reversalsRetried: retryPendingReversals } : {}),
            reminders: sendReservationReminders,
            reservations: resolveReservations,
            identityImagesPurged: purgeExpiredIdentityImages,
            reportEvidencePurged: purgeClosedReportEvidence,
            rateLimitRowsPurged: purgeOldRateLimits,
            oldRunsPurged: purgeOldRuns,
          }
        : {
            released: releaseHeldEarnings,
            ...(paymentsReady ? { payoutsReconciled: reconcilePayouts, payouts: runPayouts } : {}),
          };
    const result: Record<string, unknown> = {};
    const errors: string[] = [];
    for (const [key, fn] of Object.entries(steps)) {
      const r = await step(fn);
      if ("error" in r) {
        errors.push(`${key}: ${r.error}`);
        console.error(`[jobs] ${name}/${key} failed:`, r.error);
      } else result[key] = r.value;
    }
    if (!paymentsReady) result.paymentsSkipped = paymentsState;
    await db.query("update public.scheduled_jobs set status = $2, finished_at = now(), result = $3::jsonb, error = $4 where id = $1", [
      run.id,
      errors.length ? "failed" : "succeeded",
      jsonParam(result),
      errors.length ? errors.join("\n").slice(0, 1000) : null,
    ]);
    if (errors.length) {
      await alertOnFailure(name, run.id, errors[0]!);
      return { ...result, errors };
    }
    return result;
  } finally {
    await releaseLease(name, holder);
  }
}

/** Tells the operators when a job starts failing (not on every failing run after that). */
async function alertOnFailure(name: JobName, runId: string, message: string): Promise<void> {
  const db = await getDb();
  const previous = await maybeOne<{ status: string }>(
    db,
    "select status from public.scheduled_jobs where job_name = $1 and id <> $2 and status in ('succeeded', 'failed') order by started_at desc limit 1",
    [name, runId],
  );
  if (previous?.status === "failed") return;
  await notifyStaff({ title: `定期ジョブ（${name}）が失敗しました`, body: message, link: "/admin/jobs", adminOnly: true });
}

async function purgeOldRuns(): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ id: string }>(
    "delete from public.scheduled_jobs where started_at < now() - make_interval(days => $1) returning id",
    [KEEP_RUNS_DAYS],
  );
  return rows.length;
}

/** Used by the scheduler: has this job been started within the last N minutes (by anyone)? */
export async function ranWithin(name: JobName, minutes: number): Promise<boolean> {
  const db = await getDb();
  const row = await maybeOne(
    db,
    "select 1 from public.scheduled_jobs where job_name = $1 and started_at > now() - make_interval(mins => $2) limit 1",
    [name, minutes],
  );
  return row !== null;
}

export async function listJobRuns(limit = 30) {
  const db = await getDb();
  return db.query<{ id: string; job_name: string; status: string; started_at: Date; finished_at: Date | null; result: Record<string, unknown>; error: string | null }>(
    "select id, job_name, status, started_at, finished_at, result, error from public.scheduled_jobs order by started_at desc limit $1",
    [limit],
  );
}

export async function lastJobRuns() {
  const db = await getDb();
  return db.query<{ job_name: string; status: string; started_at: Date; error: string | null }>(
    "select distinct on (job_name) job_name, status, started_at, error from public.scheduled_jobs order by job_name, started_at desc",
  );
}
