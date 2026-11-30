"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { getDb } from "@/server/db";
import { audit } from "@/server/services/audit";
import { resolveAppeal, updateReport } from "@/server/services/reports";
import { setReviewVisibility } from "@/server/services/reviews";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const reportSchema = z.object({
  reportId: z.uuid(),
  status: z.enum(["open", "in_review", "resolved", "dismissed"]),
  resolution: z.string().trim().max(2000, "2000文字以内で入力してください").nullish(),
});

export async function updateReportAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:reports");
    const v = parseInput(reportSchema, input);
    const { ipHash } = await requestMeta();
    await updateReport(actor.id, v.reportId, { status: v.status, resolution: v.resolution || null }, ipHash);
    revalidatePath("/admin/reports");
  });
}

const appealSchema = z.object({
  appealId: z.uuid(),
  decision: z.enum(["accepted", "rejected"]),
  response: z.string().trim().min(1, "回答を入力してください").max(2000, "2000文字以内で入力してください"),
});

export async function resolveAppealAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:reports");
    const v = parseInput(appealSchema, input);
    const { ipHash } = await requestMeta();
    await resolveAppeal(actor.id, v.appealId, v.decision, v.response, ipHash);
    revalidatePath("/admin/reports");
    revalidatePath("/admin/users", "layout");
  });
}

const reviewSchema = z.object({
  reviewId: z.uuid(),
  visible: z.boolean(),
  reportId: z.uuid().nullish(),
});

export async function setReviewVisibilityAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:content");
    const v = parseInput(reviewSchema, input);
    const { ipHash } = await requestMeta();
    const status = v.visible ? "published" : "hidden";
    const creatorId = await setReviewVisibility(v.reviewId, status);
    // setReviewVisibility does not write an audit entry itself.
    await audit(await getDb(), {
      actorId: actor.id,
      action: `review.${status}`,
      targetType: "review",
      targetId: v.reviewId,
      details: { creatorId, reportId: v.reportId ?? null },
      ipHash,
    });
    if (v.reportId && !v.visible) {
      await updateReport(actor.id, v.reportId, { status: "resolved", resolution: "対象のレビューを非公開にしました" }, ipHash);
    }
    revalidatePath("/admin/reports");
  });
}
