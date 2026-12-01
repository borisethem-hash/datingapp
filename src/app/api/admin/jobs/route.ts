import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb } from "@/server/db";
import { audit } from "@/server/services/audit";
import { runJob } from "@/server/services/jobs";

/** Manually runs the reconcile job (timeouts, capture retries, reminders…). Normally run every minute. */
export const POST = apiRoute(
  { auth: "admin:payouts", body: z.object({ job: z.literal("reconcile") }), rateLimit: { name: "admin-jobs", limit: 10, windowSeconds: 60 }, allowDuringMaintenance: true },
  async ({ user, body, ipHash }) => {
    const result = await runJob(body.job);
    await audit(await getDb(), { actorId: user!.id, action: "jobs.run_manual", targetType: "job", targetId: body.job, details: result, ipHash });
    return result;
  },
);
