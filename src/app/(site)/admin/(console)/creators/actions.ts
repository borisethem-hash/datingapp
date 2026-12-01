"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { createInvitation, reviewCreatorProfile, revokeInvitation } from "@/server/services/verification";
import { rateLimit } from "@/server/services/rate-limit";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const reviewSchema = z
  .object({
    creatorId: z.uuid(),
    decision: z.enum(["approved", "rejected"]),
    note: z.string().trim().max(1000, "1000文字以内で入力してください").nullish(),
  })
  .refine((v) => v.decision === "approved" || (v.note && v.note.length > 0), { path: ["note"], message: "否認理由を入力してください" });

export async function reviewCreatorAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:review_profiles");
    const v = parseInput(reviewSchema, input);
    const { ipHash } = await requestMeta();
    await reviewCreatorProfile(actor.id, v.creatorId, v.decision, v.note || null, ipHash);
    revalidatePath("/admin/creators");
  });
}

const inviteSchema = z.object({ email: z.email("メールアドレスの形式が正しくありません").max(254) });

export async function inviteCreatorAction(input: unknown): Promise<ActionResult<{ link: string }>> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:creators");
    const v = parseInput(inviteSchema, input);
    await rateLimit(`admin-invite:${actor.id}`, 30, 3600);
    const { ipHash } = await requestMeta();
    const link = await createInvitation(actor.id, v.email.trim(), ipHash);
    revalidatePath("/admin/creators");
    return { link };
  });
}

export async function revokeInvitationAction(id: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:creators");
    const invitationId = parseInput(z.uuid(), id);
    const { ipHash } = await requestMeta();
    await revokeInvitation(actor.id, invitationId, ipHash);
    revalidatePath("/admin/creators");
  });
}
