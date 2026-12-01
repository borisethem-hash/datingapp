"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeCheck,
  Banknote,
  CalendarClock,
  ClipboardList,
  CreditCard,
  Download,
  Flag,
  IdCard,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  PhoneCall,
  Settings,
  Shapes,
  ShieldCheck,
  Timer,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Sections of the admin console. Moderators only see items without `adminOnly`. */
const GROUPS: NavGroup[] = [
  {
    label: "運用",
    items: [
      { href: "/admin", label: "ダッシュボード", icon: LayoutDashboard },
      { href: "/admin/identity", label: "本人確認", icon: IdCard },
      { href: "/admin/creators", label: "出品者審査", icon: BadgeCheck },
      { href: "/admin/users", label: "ユーザー", icon: Users },
      { href: "/admin/reports", label: "通報・異議申し立て", icon: Flag },
      { href: "/admin/support", label: "お問い合わせ", icon: LifeBuoy },
    ],
  },
  {
    label: "取引",
    items: [
      { href: "/admin/calls", label: "通話", icon: PhoneCall, adminOnly: true },
      { href: "/admin/reservations", label: "予約", icon: CalendarClock, adminOnly: true },
      { href: "/admin/payments", label: "決済・返金", icon: CreditCard, adminOnly: true },
      { href: "/admin/payouts", label: "報酬・出金", icon: Banknote, adminOnly: true },
    ],
  },
  {
    label: "サイト管理",
    items: [
      { href: "/admin/categories", label: "カテゴリー", icon: Shapes, adminOnly: true },
      { href: "/admin/announcements", label: "お知らせ", icon: Megaphone, adminOnly: true },
      { href: "/admin/settings", label: "サービス設定", icon: Settings, adminOnly: true },
    ],
  },
  {
    label: "システム",
    items: [
      { href: "/admin/audit", label: "監査ログ", icon: ClipboardList, adminOnly: true },
      { href: "/admin/jobs", label: "定期ジョブ", icon: Timer, adminOnly: true },
      { href: "/admin/export", label: "データ出力", icon: Download, adminOnly: true },
    ],
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNav({ isAdmin, roleLabel }: { isAdmin: boolean; roleLabel: string }) {
  const pathname = usePathname();
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => isAdmin || !i.adminOnly) })).filter((g) => g.items.length > 0);
  const flat = groups.flatMap((g) => g.items);

  return (
    <>
      {/* Mobile: horizontally scrollable tabs */}
      <nav aria-label="管理メニュー" className="sticky top-14 z-20 border-b border-border/80 bg-background/95 backdrop-blur md:hidden">
        <ul className="scrollbar-none flex gap-1.5 overflow-x-auto px-4 py-2">
          {flat.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href} className="shrink-0">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors",
                    active ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-white text-foreground hover:bg-secondary",
                  )}
                >
                  <item.icon className="size-4" aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Desktop: sidebar */}
      <aside className="hidden w-60 shrink-0 md:block">
        <div className="sticky top-20 rounded-2xl border border-border/80 bg-white p-3 shadow-card">
          <div className="flex items-center gap-2 px-2 pt-1 pb-3">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-gradient text-white">
              <ShieldCheck className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="font-heading text-sm leading-tight font-bold">管理画面</p>
              <p className="text-xs text-muted-foreground">{roleLabel}</p>
            </div>
          </div>
          <nav aria-label="管理メニュー" className="grid gap-3">
            {groups.map((g) => (
              <div key={g.label}>
                <p className="px-2 pb-1 text-[11px] font-bold tracking-wider text-muted-foreground">{g.label}</p>
                <ul className="grid gap-0.5">
                  {g.items.map((item) => {
                    const active = isActive(pathname, item.href);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex h-9 items-center gap-2 rounded-lg px-2 text-sm transition-colors",
                            active ? "bg-brand-soft font-bold text-primary" : "text-foreground hover:bg-secondary",
                          )}
                        >
                          <item.icon className="size-4 shrink-0" aria-hidden />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </div>
      </aside>
    </>
  );
}
