"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { isRealDate } from "@/domain/identity";
import { reviewIdentity, revokeIdentity } from "@/server/services/identity";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const reviewSchema = z
  .object({
    id: z.uuid(),
    decision: z.enum(["approved", "rejected"]),
    reason: z.string().trim().max(500, "500文字以内で入力してください").nullish(),
    dateOfBirth: z.string().refine(isRealDate, "生年月日を正しく入力してください").nullish(),
  })
  .refine((v) => v.decision === "approved" || (v.reason && v.reason.length > 0), { path: ["reason"], message: "否認理由を入力してください" });

export async function reviewIdentityAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:review_profiles");
    const v = parseInput(reviewSchema, input);
    const { ipHash } = await requestMeta();
    await reviewIdentity(actor.id, v.id, { decision: v.decision, reason: v.reason ?? null, dateOfBirth: v.dateOfBirth ?? null }, ipHash);
    revalidatePath("/admin", "layout");
  });
}

const revokeSchema = z.object({ userId: z.uuid(), reason: z.string().trim().min(1, "理由を入力してください").max(500, "500文字以内で入力してください") });

export async function revokeIdentityAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:review_profiles");
    const v = parseInput(revokeSchema, input);
    const { ipHash } = await requestMeta();
    await revokeIdentity(actor.id, v.userId, v.reason, ipHash);
    revalidatePath("/admin", "layout");
  });
}
