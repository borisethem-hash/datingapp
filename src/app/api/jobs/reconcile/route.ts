import { apiRoute } from "@/server/http/route";
import { assertCronAuthorized } from "@/server/http/cron";
import { runJob } from "@/server/services/jobs";

/** Every minute: call timeouts, stale presence, payment reconciliation, reminders, no-shows. */
const handler = apiRoute({ auth: "none", csrf: false, allowDuringMaintenance: true }, async ({ req }) => {
  await assertCronAuthorized(req);
  return runJob("reconcile");
});

export const GET = handler;
export const POST = handler;
export const maxDuration = 60;
