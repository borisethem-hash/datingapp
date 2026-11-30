import { apiRoute } from "@/server/http/route";
import { assertCronAuthorized } from "@/server/http/cron";
import { runJob } from "@/server/services/jobs";

/** Daily: release earnings whose hold period ended, then create payouts for available balances. */
const handler = apiRoute({ auth: "none", csrf: false, allowDuringMaintenance: true }, async ({ req }) => {
  await assertCronAuthorized(req);
  return runJob("payouts");
});

export const GET = handler;
export const POST = handler;
export const maxDuration = 300;
