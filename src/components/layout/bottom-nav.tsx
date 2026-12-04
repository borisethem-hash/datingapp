"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, History, House, Search, User } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "ホーム", icon: House, match: (p: string) => p === "/" },
  { href: "/creators", label: "さがす", icon: Search, match: (p: string) => p === "/creators" || p.startsWith("/categories") },
  { href: "/mypage/favorites", label: "お気に入り", icon: Heart, match: (p: string) => p.startsWith("/mypage/favorites") },
  { href: "/mypage/calls", label: "通話履歴", icon: History, match: (p: string) => p.startsWith("/mypage/calls") },
  { href: "/mypage", label: "マイページ", icon: User, match: (p: string) => p === "/mypage" || (p.startsWith("/mypage/") && !p.startsWith("/mypage/favorites") && !p.startsWith("/mypage/calls")) || p.startsWith("/creator/") },
];

/** Pages that render their own fixed bottom action bar (profile CTA, checkout, booking). */
export function hidesBottomNav(pathname: string): boolean {
  return /^\/creators\/[^/]+$/.test(pathname) || pathname.startsWith("/checkout") || pathname.startsWith("/booking");
}

export function BottomNav() {
  const pathname = usePathname() ?? "/";
  if (hidesBottomNav(pathname)) return null;
  return (
    <nav
      aria-label="メインメニュー"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-white/95 pb-safe backdrop-blur-md md:hidden"
      style={{ height: "calc(var(--bottom-nav-height) + env(safe-area-inset-bottom))" }}
    >
      <ul className="grid h-[var(--bottom-nav-height)] grid-cols-5">
        {ITEMS.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-0.5 text-[11px]",
                  active ? "font-bold text-primary" : "text-muted-foreground",
                )}
              >
                <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", active && "bg-brand-soft")}>
                  <Icon className={cn("size-5", active && item.href === "/mypage/favorites" && "fill-brand text-brand")} aria-hidden strokeWidth={active ? 2.4 : 2} />
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
