import type { Instrumentation } from "next";

/**
 * Runs once when a server instance starts:
 *  - error monitoring (Sentry) when SENTRY_DSN is set;
 *  - the in-process job scheduler, so that call timeouts, payment reconciliation, reservation reminders
 *    and payouts work without any external cron (it stays off on serverless hosts, see scheduler.ts).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const dsn = process.env.SENTRY_DSN?.trim();
  if (dsn) {
    const Sentry = await import("@sentry/nextjs");
    Sentry.init({
      dsn,
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
      // Errors only, no performance tracing.
      tracesSampleRate: 0,
    });
  }
  const { warnAboutPendingMigrations } = await import("./server/startup-check");
  const { startScheduler } = await import("./server/scheduler");
  // A database that still needs "npm run db:migrate" would only make every job fail.
  void warnAboutPendingMigrations().then((pending) => {
    if (pending.length === 0) startScheduler();
  });
}

/** Errors thrown while rendering pages, server actions and route handlers. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN?.trim()) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(error, request, context);
};
