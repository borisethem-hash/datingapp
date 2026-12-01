import Link from "next/link";
import { ArrowRight, Banknote, BadgeCheck, CreditCard, Flag, IdCard, LifeBuoy, Scale, ShieldAlert, type LucideIcon } from "lucide-react";
import type { getPendingWork } from "@/server/services/admin";
import { cn } from "@/lib/utils";

type Work = Awaited<ReturnType<typeof getPendingWork>>;

/** What needs a human right now. Moderators see the safety items, administrators also the money items. */
export function PendingWork({ work, isAdmin }: { work: Work; isAdmin: boolean }) {
  const items: { href: string; label: string; count: number; icon: LucideIcon; admin?: boolean; hideZero?: boolean }[] = [
    { href: "/admin/reports", label: "未対応・対応中の通報", count: work.reports, icon: Flag },
    { href: "/admin/identity", label: "確認待ちの本人確認書類", count: work.identity, icon: IdCard },
    { href: "/admin/creators", label: "審査待ちの出品者", count: work.creators, icon: BadgeCheck },
    { href: "/admin/reports?tab=appeals", label: "未対応の異議申し立て", count: work.appeals, icon: Scale },
    { href: "/admin/support", label: "未対応のお問い合わせ", count: work.tickets, icon: LifeBuoy },
    { href: "/admin/payments?tab=disputes", label: "対応中のチャージバック", count: work.disputes, icon: ShieldAlert, admin: true, hideZero: true },
    { href: "/admin/payments?status=capture_failed", label: "確定に失敗した決済", count: work.capture_failed, icon: CreditCard, admin: true, hideZero: true },
    { href: "/admin/payouts", label: "結果を確認できない出金", count: work.stuck_payouts, icon: Banknote, admin: true, hideZero: true },
    { href: "/admin/payments?tab=refunds", label: "出品者からの回収待ち", count: work.pending_reversals, icon: Banknote, admin: true, hideZero: true },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items
        .filter((i) => (isAdmin || !i.admin) && (!i.hideZero || i.count > 0))
        .map((i) => (
          <Link
            key={i.href}
            href={i.href}
            className="group flex items-center gap-4 rounded-2xl border border-border/80 bg-white p-4 shadow-card transition-shadow hover:shadow-lift"
          >
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", i.count > 0 ? "bg-warning-soft text-warning" : "bg-secondary text-muted-foreground")}>
              <i.icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-muted-foreground">{i.label}</span>
              <span className="block text-xl font-bold tabular">{i.count.toLocaleString("ja-JP")}件</span>
            </span>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        ))}
    </div>
  );
}
