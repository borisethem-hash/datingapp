/**
 * Runs once when a server instance starts. Starts the in-process job scheduler so that call timeouts,
 * payment reconciliation, reservation reminders and payouts work without any external cron.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { warnAboutPendingMigrations } = await import("./server/startup-check");
  const { startScheduler } = await import("./server/scheduler");
  // A database that still needs "npm run db:migrate" would only make every job fail.
  void warnAboutPendingMigrations().then((pending) => {
    if (pending.length === 0) startScheduler();
  });
}
