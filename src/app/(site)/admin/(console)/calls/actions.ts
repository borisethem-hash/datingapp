"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { terminateCallByAdmin } from "@/server/services/admin";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const schema = z.object({ callId: z.uuid(), reason: z.string().trim().min(1, "理由を入力してください").max(300, "300文字以内で入力してください") });

/** Ends a call immediately. Available to moderators too: safety incidents cannot wait for an administrator. */
export async function terminateCallAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:suspend");
    const v = parseInput(schema, input);
    const { ipHash } = await requestMeta();
    await terminateCallByAdmin(actor.id, v.callId, v.reason, ipHash);
    revalidatePath("/admin/calls", "layout");
  });
}
