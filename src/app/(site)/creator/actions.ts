"use server";

import { z } from "zod";
import { AppError, Errors, isAppError } from "@/server/errors";
import { runAction } from "@/server/http/action";
import { getDb, maybeOne } from "@/server/db";
import { getPaymentProvider } from "@/server/providers/payments";
import { getSettings } from "@/server/services/settings";
import {
  addDateOverride,
  deleteSchedule,
  replaceWeeklySchedule,
  updateCreatorPrice,
  updateCreatorProfile,
} from "@/server/services/creators";
import { submitForReview } from "@/server/services/verification";
import { jstDateString } from "@/domain/time";
import { creatorProfileSchema, zodFieldErrors, type ActionResult } from "@/lib/schemas";
import { requireActionCreator, revalidateCreatorArea } from "./_lib/guard";

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
export async function updateCreatorProfileAction(input: unknown): Promise<ActionResult<{ slug: string; status: string }>> {
  const parsed = creatorProfileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  return runAction(async () => {
    const user = await requireActionCreator();
    try {
      await updateCreatorProfile(user.creatorId, parsed.data);
    } catch (e) {
      // Slug collisions are reported on the slug field.
      if (isAppError(e) && e.status === 409) throw new AppError(e.code, e.message, 409, { fieldErrors: { slug: e.message } });
      throw e;
    }
    const db = await getDb();
    const row = await maybeOne<{ status: string }>(db, "select status from public.creator_profiles where id = $1", [user.creatorId]);
    revalidateCreatorArea(user.creatorSlug, parsed.data.slug);
    return { slug: parsed.data.slug, status: row?.status ?? "draft" };
  });
}

export async function updateCreatorPriceAction(price: unknown): Promise<ActionResult> {
  const parsed = z.coerce.number().int("料金は整数で入力してください").safeParse(price);
  if (!parsed.success) return { ok: false, fieldErrors: { price: "料金を入力してください" }, message: "料金を入力してください" };
  return runAction(async () => {
    const user = await requireActionCreator();
    try {
      await updateCreatorPrice(user.creatorId, parsed.data);
    } catch (e) {
      if (isAppError(e) && e.status === 422) throw new AppError(e.code, e.message, 422, { fieldErrors: { price: e.message } });
      throw e;
    }
    revalidateCreatorArea(user.creatorSlug);
  });
}

export async function submitForReviewAction(): Promise<ActionResult<{ status: "pending_review" | "approved" }>> {
  return runAction(async () => {
    const user = await requireActionCreator();
    const status = await submitForReview(user.creatorId);
    revalidateCreatorArea(user.creatorSlug);
    return { status };
  });
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------
const windowSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((w) => w.endMinute > w.startMinute, { message: "終了時刻は開始時刻より後にしてください" });

export async function saveWeeklyScheduleAction(input: unknown): Promise<ActionResult> {
  const parsed = z.array(windowSchema).max(50, "時間帯は50件まで登録できます").safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "入力内容を確認してください" };
  const windows = parsed.data;
  for (let d = 0; d < 7; d++) {
    const day = windows.filter((w) => w.dayOfWeek === d).sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < day.length; i++) {
      if (day[i]!.startMinute < day[i - 1]!.endMinute) return { ok: false, message: "同じ曜日の時間帯が重なっています" };
    }
  }
  return runAction(async () => {
    const user = await requireActionCreator();
    await replaceWeeklySchedule(user.creatorId, windows);
    revalidateCreatorArea(user.creatorSlug);
  });
}

const overrideSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日付を選択してください"),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    isAvailable: z.boolean(),
  })
  .refine((o) => o.endMinute > o.startMinute, { path: ["endMinute"], message: "終了時刻は開始時刻より後にしてください" });

export async function addDateOverrideAction(input: unknown): Promise<ActionResult> {
  const parsed = overrideSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: parsed.error.issues[0]?.message ?? "入力内容を確認してください" };
  return runAction(async () => {
    const user = await requireActionCreator();
    const settings = await getSettings();
    const today = jstDateString(new Date());
    const last = jstDateString(new Date(Date.now() + (settings.reservationMaxAdvanceDays + 1) * 86400000));
    if (parsed.data.date < today) throw Errors.invalid("過去の日付は登録できません", { fieldErrors: { date: "過去の日付は登録できません" } });
    if (parsed.data.date > last) {
      const msg = `${settings.reservationMaxAdvanceDays}日先までの日付を選択してください`;
      throw Errors.invalid(msg, { fieldErrors: { date: msg } });
    }
    await addDateOverride(user.creatorId, parsed.data);
    revalidateCreatorArea(user.creatorSlug);
  });
}

export async function deleteScheduleAction(id: unknown): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "対象が見つかりません" };
  return runAction(async () => {
    const user = await requireActionCreator();
    await deleteSchedule(user.creatorId, parsed.data);
    revalidateCreatorArea(user.creatorSlug);
  });
}

// ---------------------------------------------------------------------------
// Payouts: hosted payout dashboard (Stripe Express) of the connected account
// ---------------------------------------------------------------------------
export async function openPayoutDashboardAction(): Promise<ActionResult<{ url: string }>> {
  return runAction(async () => {
    const user = await requireActionCreator("creator:view_earnings");
    const db = await getDb();
    const ca = await maybeOne<{ provider_account_id: string; mode: string; details_submitted: boolean }>(
      db,
      "select provider_account_id, mode, details_submitted from public.connected_accounts where creator_id = $1",
      [user.creatorId],
    );
    if (!ca || !ca.details_submitted) throw Errors.conflict("先に本人確認（受取口座の登録）を完了してください");
    const provider = await getPaymentProvider();
    if (ca.mode !== provider.mode) throw Errors.conflict("決済モードが切り替わったため、運営者による受取アカウントの再設定が必要です");
    const link = await provider.createDashboardLink(ca.provider_account_id);
    return { url: link.url };
  });
}
