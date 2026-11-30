import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb } from "@/server/db";
import { runJob } from "@/server/services/jobs";
import { audit } from "@/server/services/audit";

/** Manually triggers the payout job (release holds + create payouts). Normally run by cron. */
export const POST = apiRoute(
  { auth: "admin:payouts", body: z.object({ action: z.literal("run") }), rateLimit: { name: "admin-payouts", limit: 5, windowSeconds: 60 }, allowDuringMaintenance: true },
  async ({ user, ipHash }) => {
    const result = await runJob("payouts");
    const db = await getDb();
    await audit(db, { actorId: user!.id, action: "payouts.run_manual", details: result, ipHash });
    return result;
  },
);
