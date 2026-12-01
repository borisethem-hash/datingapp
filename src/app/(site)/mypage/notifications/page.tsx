import type { Metadata } from "next";
import { Settings2 } from "lucide-react";
import { PageContainer, PageTitle, SectionTitle } from "@/components/common/page";
import { NotificationList, type NotificationItem } from "@/components/mypage/notification-list";
import { NotificationPrefsForm, type PrefRow } from "@/components/mypage/notification-prefs";
import { PushSubscriptionCard } from "@/components/mypage/push-subscription";
import { requirePageUser } from "@/server/auth/session";
import { getOwnProfile } from "@/server/services/users";
import { effectivePrefs, listNotifications, NOTIFICATION_TYPES, STAFF_NOTIFICATION_TYPES, type NotificationPrefs, type NotificationType } from "@/server/services/notifications";
import { dateTimeJa, relativeJa } from "@/lib/format";

export const metadata: Metadata = { title: "お知らせ", robots: { index: false } };

/** Notification types that only concern creators (hidden from members' preference list). */
const CREATOR_TYPES = new Set<NotificationType>(["incoming_call", "call_request", "reservation_requested", "review_posted", "payout"]);

export default async function NotificationsPage() {
  const user = await requirePageUser("/mypage/notifications");
  const [rows, profile] = await Promise.all([listNotifications(user.id, 100), getOwnProfile(user.id)]);
  const prefs = (profile?.notification_prefs ?? {}) as NotificationPrefs;
  const isCreator = Boolean(user.creatorId);
  const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");
  const now = requestTime();

  const items: NotificationItem[] = rows.map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    link: n.link,
    read: n.read_at !== null,
    timeLabel: relativeJa(n.created_at, now),
    timeTitle: dateTimeJa(n.created_at),
  }));

  const prefRows: PrefRow[] = (Object.keys(NOTIFICATION_TYPES) as NotificationType[])
    .filter((t) => isCreator || !CREATOR_TYPES.has(t))
    .filter((t) => isStaff || !STAFF_NOTIFICATION_TYPES.includes(t))
    .map((t): PrefRow => ({ type: t, label: NOTIFICATION_TYPES[t].label, ...effectivePrefs(prefs, t), group: CREATOR_TYPES.has(t) ? "creator" : "member" }));

  return (
    <PageContainer narrow>
      <PageTitle
        title="お知らせ"
        back="/mypage"
        actions={
          <a href="#settings" className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-primary hover:bg-brand-soft">
            <Settings2 className="size-4" aria-hidden />
            通知設定
          </a>
        }
      />
      <NotificationList items={items} />

      <section id="settings" aria-labelledby="settings-title" className="mt-10 scroll-mt-20">
        <SectionTitle id="settings-title">通知設定</SectionTitle>
        <p className="-mt-1 mb-4 text-sm text-muted-foreground">お知らせをメールやプッシュ通知でも受け取るかどうかを、種類ごとに選べます。</p>
        <div className="grid gap-4">
          <PushSubscriptionCard />
          <NotificationPrefsForm rows={prefRows} />
        </div>
      </section>
    </PageContainer>
  );
}

/** Wall-clock time of this (dynamic, per-request) render. */
function requestTime(): number {
  return Date.now();
}
