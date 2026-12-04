import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  Bell,
  CalendarClock,
  ChevronRight,
  CreditCard,
  Heart,
  History,
  LayoutDashboard,
  Mic,
  PartyPopper,
  PhoneCall,
  Settings,
  Shield,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/common/page";
import { UserAvatar } from "@/components/common/user-avatar";
import { requirePageUser } from "@/server/auth/session";
import { getActiveCallForUser, listCallHistory } from "@/server/services/calls";
import { listReservations } from "@/server/services/reservations";
import { unreadCount } from "@/server/services/notifications";
import { listFavoriteCreators } from "@/server/services/creators";
import { getOwnProfile } from "@/server/services/users";
import { getIdentityState, type IdentityState } from "@/server/services/identity";

export const metadata: Metadata = { title: "マイページ", robots: { index: false } };

const IDENTITY_LABEL: Record<IdentityState, string> = { none: "未提出", submitted: "確認中", approved: "確認済み", rejected: "再提出が必要" };

const dateFmt = new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" });

export default async function MyPage({ searchParams }: { searchParams: Promise<{ welcome?: string; error?: string }> }) {
  const user = await requirePageUser("/mypage");
  const sp = await searchParams;
  const [profile, active, upcoming, calls, unread, favorites, identity] = await Promise.all([
    getOwnProfile(user.id),
    getActiveCallForUser(user.id),
    listReservations(user.id, "customer", "upcoming"),
    listCallHistory(user.id, "customer", 1, 1),
    unreadCount(user.id),
    listFavoriteCreators(user.id),
    getIdentityState(user.id),
  ]);
  const next = upcoming[0];
  const callTotal = calls[0]?.total ?? 0;
  const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");

  const menu = [
    { href: "/mypage/calls", icon: History, label: "通話履歴", sub: `${callTotal}件` },
    { href: "/mypage/reservations", icon: CalendarClock, label: "通話予約", sub: upcoming.length ? `予定 ${upcoming.length}件` : "予定なし" },
    { href: "/mypage/favorites", icon: Heart, label: "お気に入り", sub: `${favorites.length}人` },
    { href: "/mypage/notifications", icon: Bell, label: "お知らせ", sub: unread ? `未読 ${unread}件` : "未読なし", badge: unread },
    { href: "/mypage/payments", icon: CreditCard, label: "お支払い・領収書", sub: "決済履歴" },
    { href: "/mypage/settings", icon: Settings, label: "プロフィール・設定", sub: "アイコン・パスワード" },
    { href: "/mypage/verification", icon: BadgeCheck, label: "本人確認", sub: IDENTITY_LABEL[identity.state] },
  ];

  return (
    <PageContainer narrow>
      {sp.welcome && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-highlight/40 bg-highlight-soft p-4">
          <PartyPopper className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <div className="text-sm">
            <p className="font-bold">ご登録ありがとうございます！</p>
            <p className="mt-0.5 text-muted-foreground">まずはアイコンを設定して、話したい人をさがしてみましょう。</p>
          </div>
        </div>
      )}
      {sp.error === "forbidden" && (
        <p role="alert" className="mb-5 rounded-xl border border-destructive/20 bg-danger-soft p-3 text-sm text-destructive">
          このページを表示する権限がありません。
        </p>
      )}

      {/* Profile card */}
      <section className="bg-blush overflow-hidden rounded-3xl border border-border/80 p-5 shadow-card md:p-6">
        <div className="flex items-center gap-4">
          <Link href="/mypage/settings" className="group relative shrink-0 rounded-full" aria-label="アイコンを変更">
            <span className="ring-gradient block rounded-full p-0.5">
              <UserAvatar name={user.nickname} src={user.avatarUrl} className="size-20 text-2xl" />
            </span>
            <span className="absolute -right-0.5 -bottom-0.5 grid size-7 place-items-center rounded-full border-2 border-white bg-primary text-white shadow-sm transition group-hover:scale-105">
              <Settings className="size-3.5" aria-hidden />
            </span>
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">こんにちは</p>
            <h1 className="truncate text-xl md:text-2xl">{user.nickname} さん</h1>
            {profile?.bio ? (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{profile.bio}</p>
            ) : (
              <Link href="/mypage/settings" className="mt-1 inline-block text-sm font-medium text-primary hover:underline">
                自己紹介を追加する
              </Link>
            )}
          </div>
        </div>
        {user.status === "suspended" && (
          <p className="mt-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">
            現在アカウントが一時的に利用制限されています。通話の申し込みなど一部の機能がご利用いただけません。
          </p>
        )}
      </section>

      {/* Live call / next reservation */}
      {active && (
        <Link
          href={`/call/${active.id}`}
          className="mt-4 flex items-center gap-3 rounded-2xl bg-brand-gradient p-4 text-white shadow-lift transition hover:brightness-105"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/20">
            <PhoneCall className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">通話中の画面に戻る</span>
            <span className="block text-xs text-white/85">タップして通話画面を開きます</span>
          </span>
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      )}
      {next && (
        <Link
          href="/mypage/reservations"
          className="mt-4 flex items-center gap-3 rounded-2xl border border-border/80 bg-white p-4 shadow-card transition hover:shadow-lift"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-highlight-soft text-warning">
            <CalendarClock className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted-foreground">次の通話予約</span>
            <span className="block truncate font-bold">
              {dateFmt.format(new Date(next.start_at))}・{next.creator_name}さん（{next.duration_minutes}分）
            </span>
          </span>
          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Link>
      )}

      {/* Menu */}
      <nav aria-label="マイページメニュー" className="mt-6">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {menu.map(({ href, icon: Icon, label, sub, badge }) => (
            <li key={href}>
              <Link
                href={href}
                className="relative flex h-full flex-col gap-2 rounded-2xl border border-border/80 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lift"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="font-bold">{label}</span>
                <span className="text-xs text-muted-foreground">{sub}</span>
                {badge ? (
                  <span className="absolute top-3 right-3 grid min-w-5 place-items-center rounded-full bg-destructive px-1.5 text-[11px] leading-5 font-bold text-white">
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Role entry points */}
      <div className="mt-6 grid gap-3">
        {user.creatorId ? (
          <Link
            href="/creator/dashboard"
            className="flex items-center gap-3 rounded-2xl border border-border/80 bg-white p-4 shadow-card transition hover:shadow-lift"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-white">
              <LayoutDashboard className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">出品者メニュー</span>
              <span className="block text-xs text-muted-foreground">受付状況・プロフィール・売上の管理</span>
            </span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
        ) : (
          <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-brand/40 bg-brand-soft/60 p-4 sm:flex-row sm:items-center">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-primary shadow-sm">
              <Mic className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">あなたも「話し相手」になりませんか</p>
              <p className="text-xs text-muted-foreground">料金は自分で設定。好きな時間に受付できます。</p>
            </div>
            <Button asChild variant="outline" size="sm" className="rounded-full bg-white">
              <Link href="/become-creator">
                <Sparkles aria-hidden />
                出品者について
              </Link>
            </Button>
          </div>
        )}
        {isStaff && (
          <Link href="/admin" className="flex items-center gap-3 rounded-2xl border border-border/80 bg-white p-4 shadow-card transition hover:shadow-lift">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink text-white">
              <Shield className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 font-bold">管理画面</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
        )}
      </div>

      <form action="/auth/signout" method="post" className="mt-8 text-center">
        <Button type="submit" variant="ghost" className="text-muted-foreground">
          ログアウト
        </Button>
      </form>
    </PageContainer>
  );
}
