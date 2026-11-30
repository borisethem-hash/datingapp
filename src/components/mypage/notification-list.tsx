"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Bell,
  CalendarClock,
  CheckCheck,
  ChevronRight,
  CreditCard,
  Megaphone,
  PhoneIncoming,
  PhoneOff,
  ShieldAlert,
  Star,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { api, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  /** Pre-formatted on the server to avoid hydration mismatches. */
  timeLabel: string;
  timeTitle: string;
}

function iconFor(type: string): LucideIcon {
  if (type === "incoming_call" || type === "call_request") return PhoneIncoming;
  if (type.startsWith("reservation_")) return CalendarClock;
  if (type.startsWith("payment_")) return CreditCard;
  if (type === "review_posted") return Star;
  if (type === "verification_result") return BadgeCheck;
  if (type === "payout") return Wallet;
  if (type === "announcement") return Megaphone;
  if (type === "moderation") return ShieldAlert;
  if (type === "call_ended") return PhoneOff;
  return Bell;
}

function safeLink(link: string | null): string | null {
  if (!link || !link.startsWith("/") || link.startsWith("//") || link.includes("\\")) return null;
  return link;
}

export function NotificationList({ items }: { items: NotificationItem[] }) {
  const router = useRouter();
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [pending, start] = useTransition();

  const isRead = (n: NotificationItem) => n.read || readIds.has(n.id);
  const unreadCount = items.filter((n) => !isRead(n)).length;
  const visible = useMemo(() => (filter === "unread" ? items.filter((n) => !(n.read || readIds.has(n.id))) : items), [filter, items, readIds]);

  async function markRead(ids: string[] | "all") {
    await api("/api/notifications", { body: { action: "read", ids } });
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const n of items) if (ids === "all" || ids.includes(n.id)) next.add(n.id);
      return next;
    });
  }

  function markAll() {
    start(async () => {
      try {
        await markRead("all");
        toast.success("すべて既読にしました");
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  function markOne(id: string) {
    start(async () => {
      try {
        await markRead([id]);
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  function onOpen(n: NotificationItem) {
    if (isRead(n)) return;
    // Fire and forget: navigation must not wait for the read receipt. Refresh afterwards so the header badge updates.
    markRead([n.id]).then(
      () => router.refresh(),
      () => undefined,
    );
  }

  if (items.length === 0) {
    return <EmptyState icon={Bell} title="お知らせはまだありません" description="予約の確定や決済の完了、運営からのお知らせなどがここに届きます。" />;
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="表示の切り替え" className="inline-flex rounded-full bg-secondary p-1 text-sm">
          {(
            [
              ["all", "すべて"],
              ["unread", `未読${unreadCount > 0 ? `（${unreadCount}）` : ""}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn("rounded-full px-3.5 py-1 font-medium transition-colors", filter === key ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" className="ml-auto rounded-full" onClick={markAll} disabled={pending || unreadCount === 0}>
          <CheckCheck aria-hidden />
          すべて既読にする
        </Button>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-muted-foreground">未読のお知らせはありません。</p>
      ) : (
        <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-white shadow-card">
          {visible.map((n) => {
            const Icon = iconFor(n.type);
            const read = isRead(n);
            const href = safeLink(n.link);
            const content = (
              <>
                <span className={cn("relative grid size-10 shrink-0 place-items-center rounded-xl", read ? "bg-secondary text-muted-foreground" : "bg-brand-soft text-primary")}>
                  <Icon className="size-5" aria-hidden />
                  {!read && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-white bg-highlight" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm", read ? "font-medium text-foreground/80" : "font-bold")}>
                    {!read && <span className="sr-only">未読：</span>}
                    {n.title}
                  </span>
                  {n.body && <span className="mt-0.5 block text-xs leading-5 whitespace-pre-line text-muted-foreground">{n.body}</span>}
                  <time className="mt-1 block text-[11px] text-muted-foreground" title={n.timeTitle}>
                    {n.timeLabel}
                  </time>
                </span>
              </>
            );
            return (
              <li key={n.id} className={cn(!read && "bg-brand-soft/30")}>
                {href ? (
                  <Link href={href} onClick={() => onOpen(n)} className="flex items-start gap-3 p-4 transition-colors hover:bg-muted/60">
                    {content}
                    <ChevronRight className="mt-2.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 p-4">
                    {content}
                    {!read && (
                      <Button variant="ghost" size="xs" className="mt-1.5 shrink-0" onClick={() => markOne(n.id)} disabled={pending}>
                        既読にする
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
