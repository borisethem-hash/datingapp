import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, MessageSquareQuote, PhoneIncoming } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { UserAvatar } from "@/components/common/user-avatar";
import { RESERVATION_TONE } from "@/components/creator/status";
import { ReservationActions } from "@/components/creator/reservation-actions";
import { requirePageCreator } from "@/server/auth/session";
import { listReservations, reservationJoinState, RESERVATION_STATUS_LABELS, type ReservationRow } from "@/server/services/reservations";
import { getSettings } from "@/server/services/settings";
import { shortDateTimeJa, timeJa, yen } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "予約管理" };

type Props = { searchParams: Promise<{ scope?: string }> };

function ReservationCard({ r, joinWindowMinutes, showActions }: { r: ReservationRow; joinWindowMinutes: number; showActions: boolean }) {
  const label = `${shortDateTimeJa(r.start_at)}〜${timeJa(r.end_at)}`;
  const join = reservationJoinState(r, joinWindowMinutes);
  return (
    <li className={cn("rounded-2xl border bg-white p-4 shadow-card", r.status === "pending" ? "border-warning/40" : "border-border/80")}>
      <div className="flex items-start gap-3">
        <Link href={`/members/${r.customer_id}`} aria-label={`${r.customer_nickname}さんのプロフィール`}>
          <UserAvatar name={r.customer_nickname} src={r.customer_avatar} className="size-10" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-heading text-base font-bold tabular">{label}</p>
            <StatusPill tone={RESERVATION_TONE[r.status] ?? "default"}>{RESERVATION_STATUS_LABELS[r.status] ?? r.status}</StatusPill>
            {r.is_demo && <StatusPill>DEMO</StatusPill>}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <Link href={`/members/${r.customer_id}`} className="font-medium text-primary hover:underline">
              {r.customer_nickname} さん
            </Link>
            ・{r.duration_minutes}分・{r.price_per_minute.toLocaleString("ja-JP")}円/分
            <span className="whitespace-nowrap">（最大 {yen(r.price_per_minute * r.duration_minutes)}）</span>
          </p>
          {r.message && (
            <p className="mt-2 flex gap-1.5 rounded-xl bg-secondary p-2.5 text-sm">
              <MessageSquareQuote className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="whitespace-pre-wrap">{r.message}</span>
            </p>
          )}
          {r.cancel_reason && <p className="mt-2 text-xs text-muted-foreground">理由：{r.cancel_reason}</p>}
          {join === "open" && (
            <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-success-soft p-2.5 text-xs font-bold text-success">
              <PhoneIncoming className="size-4" aria-hidden />
              まもなく購入者から着信があります。このページを開いたままお待ちください。
            </p>
          )}
          {showActions && (
            <div className="mt-3">
              <ReservationActions id={r.id} status={r.status} label={label} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export default async function CreatorReservationsPage({ searchParams }: Props) {
  const [user, sp] = await Promise.all([requirePageCreator("/creator/reservations"), searchParams]);
  const scope = sp.scope === "past" ? "past" : "upcoming";
  const [rows, settings] = await Promise.all([listReservations(user.id, "creator", scope), getSettings()]);
  const pending = scope === "upcoming" ? rows.filter((r) => r.status === "pending") : [];
  const others = scope === "upcoming" ? rows.filter((r) => r.status !== "pending") : rows;

  return (
    <PageContainer narrow>
      <PageTitle
        title="予約管理"
        description={
          settings.reservationRequiresApproval
            ? "届いた予約申請を承認すると予約が確定します。開始時刻までに承認されなかった申請は自動的に期限切れになります。"
            : "予約は申し込みと同時に確定します。都合が悪くなった場合はキャンセルできます。"
        }
        actions={
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link href="/creator/schedule">受付時間</Link>
          </Button>
        }
      />

      <nav aria-label="予約の表示切り替え" className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-secondary p-1">
        {(
          [
            ["upcoming", "今後の予約", "/creator/reservations"],
            ["past", "過去の予約", "/creator/reservations?scope=past"],
          ] as const
        ).map(([value, label, href]) => (
          <Link
            key={value}
            href={href}
            aria-current={scope === value ? "page" : undefined}
            className={cn(
              "inline-flex h-10 items-center justify-center rounded-full text-sm font-bold transition-colors",
              scope === value ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title={scope === "upcoming" ? "今後の予約はありません" : "過去の予約はありません"}
          description={scope === "upcoming" ? "受付時間を設定すると、購入者があなたの空き時間に予約できるようになります。" : undefined}
          action={
            scope === "upcoming" ? (
              <Button asChild className="rounded-full">
                <Link href="/creator/schedule">受付時間を設定する</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6">
          {pending.length > 0 && (
            <section aria-labelledby="pending-title">
              <h2 id="pending-title" className="mb-3 flex items-center gap-2 text-base font-bold">
                承認待ち
                <StatusPill tone="warning">{pending.length}件</StatusPill>
              </h2>
              <ul className="grid gap-3">
                {pending.map((r) => (
                  <ReservationCard key={r.id} r={r} joinWindowMinutes={settings.reservationJoinWindowMinutes} showActions />
                ))}
              </ul>
            </section>
          )}
          {others.length > 0 && (
            <section aria-labelledby={pending.length > 0 ? "list-title" : undefined}>
              {pending.length > 0 && (
                <h2 id="list-title" className="mb-3 text-base font-bold">
                  確定済み
                </h2>
              )}
              <ul className="grid gap-3">
                {others.map((r) => (
                  <ReservationCard key={r.id} r={r} joinWindowMinutes={settings.reservationJoinWindowMinutes} showActions={scope === "upcoming"} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </PageContainer>
  );
}
