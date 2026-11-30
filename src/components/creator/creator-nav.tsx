"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  History,
  LayoutDashboard,
  MessageSquareText,
  UserRound,
  Wallet,
  Banknote,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const CREATOR_NAV_ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/creator/dashboard", label: "ダッシュボード", icon: LayoutDashboard },
  { href: "/creator/profile", label: "プロフィール", icon: UserRound },
  { href: "/creator/schedule", label: "受付時間", icon: CalendarClock },
  { href: "/creator/reservations", label: "予約", icon: CalendarDays },
  { href: "/creator/calls", label: "通話履歴", icon: History },
  { href: "/creator/earnings", label: "売上", icon: Wallet },
  { href: "/creator/payouts", label: "出金", icon: Banknote },
  { href: "/creator/reviews", label: "レビュー", icon: MessageSquareText },
  { href: "/creator/verification", label: "本人確認", icon: BadgeCheck },
];

/** Sub-navigation shared by every /creator/* page. Horizontally scrollable on phones, sticky under the header. */
export function CreatorNav() {
  const pathname = usePathname() ?? "";
  const activeRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    // Keep the current tab visible on narrow screens.
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <nav aria-label="出品者メニュー" className="sticky top-14 z-30 border-b border-border/70 bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
      <ul className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 py-2 scrollbar-none">
        {CREATOR_NAV_ITEMS.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href} className="shrink-0">
              <Link
                ref={active ? activeRef : undefined}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm whitespace-nowrap transition-colors",
                  active ? "bg-primary font-bold text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
