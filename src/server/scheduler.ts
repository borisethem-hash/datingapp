import "server-only";

/**
 * In-process scheduler for `next start` (single server, container or VM).
 *
 * Safe to run on several instances and next to an external cron: every job takes a database lease, so
 * runs never overlap. Serverless hosts freeze between requests, so there the scheduler stays off and
 * Vercel Cron / Supabase Cron must call /api/jobs/* instead (see README).
 */
const TICK_MS = 60_000;
const FIRST_TICK_MS = 15_000;
const PAYOUTS_EVERY_MINUTES = 12 * 60;

const g = globalThis as unknown as { __talkroomScheduler?: { timer: NodeJS.Timeout; running: boolean } };

export function schedulerEnabled(): boolean {
  const flag = process.env.INTERNAL_SCHEDULER?.trim();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return !process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME;
}

async function tick(): Promise<void> {
  const { runJob, ranWithin } = await import("./services/jobs");
  await runJob("reconcile");
  if (!(await ranWithin("payouts", PAYOUTS_EVERY_MINUTES))) await runJob("payouts");
}

export function startScheduler(): void {
  if (!schedulerEnabled() || g.__talkroomScheduler) return;
  const state = { timer: undefined as unknown as NodeJS.Timeout, running: false };
  const run = async () => {
    if (state.running) return;
    state.running = true;
    try {
      await tick();
    } catch (e) {
      // e.g. database unreachable: keep the timer, the next tick tries again.
      console.error("[scheduler] tick failed:", e instanceof Error ? e.message : "unknown");
    } finally {
      state.running = false;
    }
  };
  state.timer = setInterval(() => void run(), TICK_MS);
  state.timer.unref();
  setTimeout(() => void run(), FIRST_TICK_MS).unref();
  g.__talkroomScheduler = state;
}
