"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { resolvePayoutManually } from "@/server/services/earnings";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const schema = z.object({ payoutId: z.uuid(), status: z.enum(["paid", "failed"]) });

export async function resolvePayoutAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:payouts");
    const v = parseInput(schema, input);
    const { ipHash } = await requestMeta();
    await resolvePayoutManually(actor.id, v.payoutId, v.status, ipHash);
    revalidatePath("/admin/payouts");
  });
}
