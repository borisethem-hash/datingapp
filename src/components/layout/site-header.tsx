import Link from "next/link";
import { BadgeCheck, Bell, LayoutDashboard, Search, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "./brand";
import { UserMenu } from "./user-menu";
import type { SessionUser } from "@/server/auth/session";

/** Thin strip above the header, as on Japanese matching sites: who may use the service and who is listed. */
export function TopNotice() {
  return (
    <div className="bg-cta text-white">
      <p className="mx-auto flex max-w-6xl items-center justify-center gap-x-4 px-4 py-1 text-[11px] leading-5 font-bold sm:justify-between">
        <span>18歳未満の方はご利用いただけません</span>
        <span className="hidden items-center gap-1 sm:inline-flex">
          <BadgeCheck className="size-3.5" aria-hidden />
          掲載している出品者は全員、本人確認済みです
        </span>
      </p>
    </div>
  );
}

export function SiteHeader({
  user,
  unread,
  serviceName,
  logoUrl,
}: {
  user: SessionUser | null;
  unread: number;
  serviceName: string;
  logoUrl: string | null;
}) {
  const isCreator = Boolean(user?.creatorId);
  const isStaff = user?.roles.includes("admin") || user?.roles.includes("moderator");
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/75">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 md:h-16 md:gap-3">
        <BrandLogo name={serviceName} logoUrl={logoUrl} />
        <form action="/creators" className="ml-4 hidden max-w-sm flex-1 md:block" role="search">
          <label className="sr-only" htmlFor="header-search">
            出品者を検索
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-primary" aria-hidden />
            <input
              id="header-search"
              name="q"
              type="search"
              placeholder="話したいテーマ・名前でさがす"
              className="h-10 w-full rounded-full border border-border bg-secondary/70 pr-4 pl-9 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-white focus-visible:ring-3 focus-visible:ring-ring/20"
            />
          </div>
        </form>
        <nav className="ml-auto flex items-center gap-1" aria-label="ヘッダーメニュー">
          <Link href="/how-it-works" className="hidden rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground lg:block">
            サービスの使い方
          </Link>
          <Link href="/creators" className={`size-10 place-items-center rounded-md md:hidden ${user ? "grid" : "hidden"}`} aria-label="出品者をさがす">
            <Search className="size-5" />
          </Link>
          {user ? (
            <>
              {isStaff && (
                <Button asChild variant="ghost" size="sm" className="hidden md:inline-flex">
                  <Link href="/admin">
                    <Shield aria-hidden />
                    管理画面
                  </Link>
                </Button>
              )}
              {isCreator && (
                <Button asChild variant="ghost" size="sm" className="hidden md:inline-flex">
                  <Link href="/creator/dashboard">
                    <LayoutDashboard aria-hidden />
                    出品者メニュー
                  </Link>
                </Button>
              )}
              <Link
                href="/mypage/notifications"
                className="relative grid size-10 place-items-center rounded-md hover:bg-muted"
                aria-label={unread > 0 ? `お知らせ（未読${unread}件）` : "お知らせ"}
              >
                <Bell className="size-5" />
                {unread > 0 && (
                  <span className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-bold text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
              <UserMenu user={{ nickname: user.nickname, avatarUrl: user.avatarUrl, isCreator, isStaff: Boolean(isStaff) }} />
            </>
          ) : (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/login">ログイン</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/register">
                  <span className="sm:hidden">無料登録</span>
                  <span className="hidden sm:inline">無料会員登録</span>
                </Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
