import "server-only";
import { getDb, maybeOne } from "@/server/db";
import { getEnv } from "@/server/env";
import { sendEmail } from "@/server/providers/email";
import { sendPush } from "@/server/providers/push";
import { getSettings } from "./settings";

export const NOTIFICATION_TYPES = {
  incoming_call: { label: "新規着信", email: false, push: true },
  call_request: { label: "通話申し込み", email: false, push: true },
  reservation_requested: { label: "通話予約の申請", email: true, push: true },
  reservation_confirmed: { label: "予約の承認", email: true, push: true },
  reservation_cancelled: { label: "予約のキャンセル", email: true, push: true },
  reservation_reminder: { label: "予約開始前のリマインダー", email: true, push: true },
  call_ended: { label: "通話終了", email: false, push: false },
  payment_succeeded: { label: "決済完了", email: true, push: false },
  payment_failed: { label: "決済失敗", email: true, push: true },
  review_posted: { label: "レビュー投稿", email: false, push: true },
  verification_result: { label: "本人確認結果", email: true, push: true },
  payout: { label: "報酬支払い", email: true, push: false },
  announcement: { label: "運営からのお知らせ", email: false, push: false },
  report_result: { label: "通報への対応結果", email: false, push: false },
  moderation: { label: "アカウントに関する連絡", email: true, push: false },
  staff_alert: { label: "運営向けアラート", email: true, push: true },
} as const;

/** Shown in the settings only to members of the operating team. */
export const STAFF_NOTIFICATION_TYPES: readonly string[] = ["staff_alert"];

export type NotificationType = keyof typeof NOTIFICATION_TYPES;
export type NotificationPrefs = Partial<Record<NotificationType, { email?: boolean; push?: boolean }>>;

export function effectivePrefs(prefs: NotificationPrefs, type: NotificationType) {
  const d = NOTIFICATION_TYPES[type];
  return { email: prefs[type]?.email ?? d.email, push: prefs[type]?.push ?? d.push };
}

export interface NotifyInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
}

/**
 * Creates an in-app notification and fans out to e-mail / Web Push according to the user's settings.
 * Call AFTER the business transaction commits. Delivery failures never throw.
 */
export async function notify(input: NotifyInput): Promise<void> {
  const db = await getDb();
  const user = await maybeOne<{ email: string | null; prefs: NotificationPrefs; status: string }>(
    db,
    `select u.email, p.notification_prefs as prefs, p.status
     from public.profiles p join auth.users u on u.id = p.id where p.id = $1`,
    [input.userId],
  );
  if (!user || user.status === "deleted") return;
  await db.query(
    "insert into public.notifications (user_id, type, title, body, link) values ($1, $2, $3, $4, $5)",
    [input.userId, input.type, input.title, input.body ?? null, input.link ?? null],
  );
  const prefs = effectivePrefs(user.prefs ?? {}, input.type);
  const env = getEnv();
  const tasks: Promise<unknown>[] = [];
  if (prefs.push) {
    tasks.push(
      sendPush(input.userId, { title: input.title, body: input.body ?? "", url: input.link ?? "/", tag: input.type }).catch(() => 0),
    );
  }
  if (prefs.email && user.email && !user.email.endsWith("@invalid.local")) {
    const settings = await getSettings();
    const link = input.link ? `${env.appUrl}${input.link}` : env.appUrl;
    tasks.push(
      sendEmail({
        to: user.email,
        subject: `【${settings.serviceName}】${input.title}`,
        text: `${input.title}\n\n${input.body ?? ""}\n\n${link}\n\n※このメールは送信専用です。通知設定はマイページから変更できます。\n${settings.serviceName}`,
      }).catch(() => false),
    );
  }
  await Promise.all(tasks);
}

/** Alerts the operators (new reports, documents to review, failed captures…). Never throws. */
export async function notifyStaff(input: { title: string; body?: string; link: string; adminOnly?: boolean }): Promise<void> {
  try {
    const db = await getDb();
    const staff = await db.query<{ user_id: string }>(
      `select distinct r.user_id from public.user_roles r join public.profiles p on p.id = r.user_id and p.status = 'active'
       where r.role = 'admin' or (r.role = 'moderator' and not $1::boolean) limit 50`,
      [input.adminOnly ?? false],
    );
    await Promise.all(staff.map((s) => notify({ userId: s.user_id, type: "staff_alert", title: input.title, body: input.body, link: input.link })));
  } catch (e) {
    console.error("[notifications] staff alert failed", e instanceof Error ? e.message : "unknown");
  }
}

export async function listNotifications(userId: string, limit = 50) {
  const db = await getDb();
  return db.query<{ id: string; type: string; title: string; body: string | null; link: string | null; read_at: Date | null; created_at: Date }>(
    `select id, type, title, body, link, read_at, created_at from public.notifications
     where user_id = $1 order by created_at desc limit $2`,
    [userId, limit],
  );
}

export async function unreadCount(userId: string): Promise<number> {
  const db = await getDb();
  const row = await maybeOne<{ n: number }>(
    db,
    "select count(*)::int as n from public.notifications where user_id = $1 and read_at is null",
    [userId],
  );
  return row?.n ?? 0;
}

export async function markRead(userId: string, ids: string[] | "all"): Promise<void> {
  const db = await getDb();
  if (ids === "all") {
    await db.query("update public.notifications set read_at = now() where user_id = $1 and read_at is null", [userId]);
    return;
  }
  if (ids.length === 0) return;
  await db.query(
    `update public.notifications set read_at = now()
     where user_id = $1 and read_at is null and id in (select (jsonb_array_elements_text($2::jsonb))::uuid)`,
    [userId, JSON.stringify(ids)],
  );
}

export async function updateNotificationPrefs(userId: string, prefs: NotificationPrefs): Promise<void> {
  const db = await getDb();
  const clean: NotificationPrefs = {};
  for (const key of Object.keys(NOTIFICATION_TYPES) as NotificationType[]) {
    const p = prefs[key];
    if (p) clean[key] = { email: Boolean(p.email), push: Boolean(p.push) };
  }
  await db.query("update public.profiles set notification_prefs = $2::jsonb where id = $1", [userId, JSON.stringify(clean)]);
}

export async function savePushSubscription(
  userId: string,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent: string | null,
): Promise<void> {
  const db = await getDb();
  await db.query(
    `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
     values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, userAgent?.slice(0, 300) ?? null],
  );
}

export async function deletePushSubscription(userId: string, endpoint: string): Promise<void> {
  const db = await getDb();
  await db.query("delete from public.push_subscriptions where user_id = $1 and endpoint = $2", [userId, endpoint]);
}
