import "server-only";
import { after } from "next/server";
import { schedulerEnabled } from "./scheduler";

/** The reconcile job is meant to run every minute (call timeouts, stale presence, payment retries). */
const RECONCILE_EVERY_MS = 60_000;

const g = globalThis as unknown as { __talkroomJobPoke?: number };

/**
 * Serverless hosts (Vercel) freeze between requests, so the in-process scheduler is off there and the
 * free Vercel plan allows cron jobs only once a day. Instead, API traffic runs the every-minute job after
 * the response has been sent: at most once a minute per instance, and never twice at the same time across
 * instances (the job takes a database lease). Without traffic nothing is waiting to be reconciled anyway;
 * the daily cron in vercel.json and payouts cover the rest.
 */
export function runDueJobsAfterResponse(): void {
  if (schedulerEnabled()) return;
  const now = Date.now();
  if (g.__talkroomJobPoke !== undefined && now - g.__talkroomJobPoke < RECONCILE_EVERY_MS) return;
  g.__talkroomJobPoke = now;
  after(async () => {
    try {
      const { ranWithin, runJob } = await import("./services/jobs");
      if (!(await ranWithin("reconcile", 1))) await runJob("reconcile");
    } catch (e) {
      console.error("[jobs] background reconcile failed:", e instanceof Error ? e.message : "unknown");
    }
  });
}
