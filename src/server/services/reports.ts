import "server-only";
import { getDb, maybeOne, one } from "@/server/db";
import { Errors } from "@/server/errors";
import type { SessionUser } from "@/server/auth/session";
import { audit } from "./audit";
import { notify, notifyStaff } from "./notifications";
import { terminateSession } from "./calls";

export const REPORT_CATEGORIES = {
  spam: "迷惑行為",
  harassment: "ハラスメント",
  inappropriate_speech: "不適切な発言",
  solicitation: "外部サービスへの不適切な勧誘",
  impersonation: "なりすまし",
  fraud: "詐欺",
  sexual_request: "性的サービスの要求",
  minor: "未成年者に関する問題",
  other: "その他",
} as const;
export type ReportCategory = keyof typeof REPORT_CATEGORIES;

export interface ReportInput {
  targetUserId?: string | null;
  creatorId?: string | null;
  callSessionId?: string | null;
  reviewId?: string | null;
  category: ReportCategory;
  detail?: string | null;
}

export async function createReport(reporter: SessionUser, input: ReportInput): Promise<string> {
  const db = await getDb();
  let target = input.targetUserId ?? null;
  if (!target && input.creatorId) {
    target = (await maybeOne<{ user_id: string }>(db, "select user_id from public.creator_profiles where id = $1", [input.creatorId]))?.user_id ?? null;
  }
  if (input.callSessionId) {
    const s = await maybeOne<{ customer_id: string; creator_user_id: string }>(
      db,
      "select customer_id, creator_user_id from public.call_sessions where id = $1",
      [input.callSessionId],
    );
    if (!s || (s.customer_id !== reporter.id && s.creator_user_id !== reporter.id)) throw Errors.notFound("通話が見つかりません");
    target ??= s.customer_id === reporter.id ? s.creator_user_id : s.customer_id;
  }
  if (input.reviewId) {
    const r = await maybeOne<{ customer_id: string }>(db, "select customer_id from public.reviews where id = $1", [input.reviewId]);
    if (!r) throw Errors.notFound("レビューが見つかりません");
    target ??= r.customer_id;
  }
  if (!target) throw Errors.invalid("通報対象を指定してください");
  if (target === reporter.id) throw Errors.invalid("自分自身は通報できません");
  const row = await one<{ id: string }>(
    db,
    `insert into public.reports (reporter_id, target_user_id, call_session_id, review_id, category, detail)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [reporter.id, target, input.callSessionId ?? null, input.reviewId ?? null, input.category, input.detail?.slice(0, 2000) ?? null],
  );
  const urgent = input.category === "minor" || input.category === "sexual_request";
  await notifyStaff({
    title: `${urgent ? "【至急】" : ""}新しい通報があります（${REPORT_CATEGORIES[input.category]}）`,
    body: input.detail?.slice(0, 200) || undefined,
    link: "/admin/reports",
  });
  return row.id;
}

export async function updateReport(actorId: string, reportId: string, input: { status: "open" | "in_review" | "resolved" | "dismissed"; resolution?: string | null }, ipHash?: string): Promise<void> {
  const db = await getDb();
  const closed = await db.tx(async (q) => {
    const before = await maybeOne<{ status: string; reporter_id: string }>(q, "select status, reporter_id from public.reports where id = $1 for update", [reportId]);
    if (!before) throw Errors.notFound("通報が見つかりません");
    await q.query(
      `update public.reports set status = $2, resolution = coalesce($3, resolution), assigned_to = coalesce(assigned_to, $4),
              resolved_at = case when $2 in ('resolved','dismissed') then now() else null end
       where id = $1`,
      [reportId, input.status, input.resolution ?? null, actorId],
    );
    await audit(q, { actorId, action: "report.update", targetType: "report", targetId: reportId, details: input, ipHash });
    const done = (s: string) => s === "resolved" || s === "dismissed";
    return done(input.status) && !done(before.status) ? before.reporter_id : null;
  });
  if (closed) await notifyReporter(closed);
}

/** Closes the loop with the reporter without disclosing which action was taken against whom. */
async function notifyReporter(reporterId: string): Promise<void> {
  await notify({
    userId: reporterId,
    type: "report_result",
    title: "ご報告いただいた内容の確認が完了しました",
    body: "ご協力ありがとうございました。プライバシー保護のため、対応の詳細はお伝えできない場合があります。",
    link: "/mypage/notifications",
  });
}

export type ModerationAction = "warning" | "suspend" | "ban" | "hide_profile" | "unhide_profile" | "restore";

export const MODERATION_LABELS: Record<ModerationAction, string> = {
  warning: "注意・警告",
  suspend: "一時停止",
  ban: "永久停止",
  hide_profile: "プロフィール非公開",
  unhide_profile: "プロフィール再公開",
  restore: "停止解除",
};

/** Moderation actions. Suspending/banning also ends live calls and cancels future reservations. */
export async function moderateUser(
  actorId: string,
  userId: string,
  action: ModerationAction,
  reason: string,
  opts: { days?: number; reportId?: string | null; ipHash?: string },
): Promise<void> {
  if (!reason.trim()) throw Errors.invalid("理由を入力してください");
  if (actorId === userId) throw Errors.invalid("自分自身には操作できません");
  const db = await getDb();
  let reporter: string | null = null;
  const live = await db.tx(async (q) => {
    const target = await maybeOne<{ id: string }>(q, "select id from public.profiles where id = $1 for update", [userId]);
    if (!target) throw Errors.notFound("ユーザーが見つかりません");
    const expires = action === "suspend" ? new Date(Date.now() + (opts.days ?? 7) * 86400000).toISOString() : null;
    await q.query(
      `insert into public.moderation_actions (user_id, action, reason, report_id, expires_at, actor_id)
       values ($1, $2, $3, $4, $5::timestamptz, $6)`,
      [userId, action, reason.slice(0, 1000), opts.reportId ?? null, expires, actorId],
    );
    switch (action) {
      case "suspend":
        await q.query("update public.profiles set status = 'suspended', suspended_until = $2::timestamptz where id = $1 and status <> 'deleted'", [userId, expires]);
        break;
      case "ban":
        await q.query("update public.profiles set status = 'banned', suspended_until = null where id = $1 and status <> 'deleted'", [userId]);
        break;
      case "restore":
        await q.query("update public.profiles set status = 'active', suspended_until = null where id = $1 and status in ('suspended','banned')", [userId]);
        break;
      case "hide_profile":
        await q.query("update public.creator_profiles set status = 'hidden' where user_id = $1 and status = 'approved'", [userId]);
        break;
      case "unhide_profile":
        await q.query("update public.creator_profiles set status = 'approved' where user_id = $1 and status = 'hidden'", [userId]);
        break;
      case "warning":
        break;
    }
    if (action === "suspend" || action === "ban" || action === "hide_profile") {
      await q.query(
        "update public.creator_status set status = 'offline' where creator_id in (select id from public.creator_profiles where user_id = $1)",
        [userId],
      );
    }
    if (action === "suspend" || action === "ban") {
      await q.query(
        `update public.reservations set status = 'cancelled_by_admin', cancel_reason = '運営によるキャンセル', cancelled_at = now()
         where (customer_id = $1 or creator_user_id = $1) and status in ('pending','confirmed')`,
        [userId],
      );
    }
    if (opts.reportId) {
      const closed = await q.query<{ reporter_id: string }>(
        `update public.reports set status = 'resolved', resolved_at = now(), resolution = coalesce(resolution, $2), assigned_to = coalesce(assigned_to, $3)
         where id = $1 and status in ('open', 'in_review') returning reporter_id`,
        [opts.reportId, `${MODERATION_LABELS[action]}: ${reason.slice(0, 200)}`, actorId],
      );
      reporter = closed[0]?.reporter_id ?? null;
    }
    await audit(q, { actorId, action: `moderation.${action}`, targetType: "user", targetId: userId, details: { reason, days: opts.days ?? null, reportId: opts.reportId ?? null }, ipHash: opts.ipHash });
    if (action === "suspend" || action === "ban") {
      return q.query<{ id: string }>(
        `select id from public.call_sessions where (customer_id = $1 or creator_user_id = $1)
         and status in ('requested','ringing','accepted','connecting','active','reconnecting')`,
        [userId],
      );
    }
    return [];
  });
  for (const s of live) await terminateSession(s.id, { reason: "admin_terminated", actorId });
  const notifyTo = reporter as string | null;
  if (notifyTo) await notifyReporter(notifyTo);
  await notify({
    userId,
    type: "moderation",
    title: `運営からのお知らせ（${MODERATION_LABELS[action]}）`,
    body: `理由: ${reason}\n内容に異議がある場合は「プロフィール・設定」から異議申し立てができます。`,
    link: "/mypage/settings",
  });
}

/** Moderation history of a member and the state of their latest appeal (shown in their settings). */
export async function getOwnModeration(userId: string) {
  const db = await getDb();
  const [actions, appeal] = await Promise.all([
    db.query<{ id: string; action: ModerationAction; reason: string; created_at: Date; expires_at: Date | null }>(
      "select id, action, reason, created_at, expires_at from public.moderation_actions where user_id = $1 order by created_at desc limit 10",
      [userId],
    ),
    maybeOne<{ status: "open" | "accepted" | "rejected"; body: string; response: string | null; created_at: Date; moderation_action_id: string | null }>(
      db,
      "select status, body, response, created_at, moderation_action_id from public.appeals where user_id = $1 order by created_at desc limit 1",
      [userId],
    ),
  ]);
  return { actions, appeal };
}

export async function createAppeal(user: SessionUser, body: string): Promise<void> {
  if (!body.trim()) throw Errors.invalid("内容を入力してください", { fieldErrors: { body: "内容を入力してください" } });
  const db = await getDb();
  const last = await maybeOne<{ id: string }>(
    db,
    "select id from public.moderation_actions where user_id = $1 and action not in ('restore', 'unhide_profile') order by created_at desc limit 1",
    [user.id],
  );
  if (!last) throw Errors.conflict("異議申し立ての対象となる措置はありません");
  const open = await maybeOne(db, "select 1 from public.appeals where user_id = $1 and (status = 'open' or moderation_action_id = $2)", [user.id, last.id]);
  if (open) throw Errors.conflict("この措置への異議申し立ては既に受け付けています");
  await db.query("insert into public.appeals (user_id, moderation_action_id, body) values ($1, $2, $3)", [user.id, last?.id ?? null, body.slice(0, 2000)]);
  await notifyStaff({ title: "異議申し立てがあります", body: `${user.nickname} さん`, link: "/admin/reports?tab=appeals" });
}

export async function resolveAppeal(actorId: string, appealId: string, decision: "accepted" | "rejected", response: string, ipHash?: string): Promise<void> {
  const db = await getDb();
  const appeal = await db.tx(async (q) => {
    const a = await maybeOne<{ user_id: string }>(
      q,
      "update public.appeals set status = $2, response = $3, handled_by = $4 where id = $1 and status = 'open' returning user_id",
      [appealId, decision, response.slice(0, 2000), actorId],
    );
    if (!a) throw Errors.notFound("異議申し立てが見つかりません");
    await audit(q, { actorId, action: `appeal.${decision}`, targetType: "appeal", targetId: appealId, details: { response }, ipHash });
    return a;
  });
  if (decision === "accepted") await moderateUser(actorId, appeal.user_id, "restore", `異議申し立て承認: ${response}`, { ipHash });
  else await notify({ userId: appeal.user_id, type: "moderation", title: "異議申し立ての結果", body: response, link: "/mypage/settings" });
}
