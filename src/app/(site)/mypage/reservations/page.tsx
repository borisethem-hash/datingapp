import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CircleAlert, Info, MessageSquareText, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { CancelReservationButton } from "@/components/mypage/cancel-reservation";
import { RefreshAt } from "@/components/mypage/refresh-at";
import { RESERVATION_TONE } from "@/components/mypage/labels";
import { requirePageUser } from "@/server/auth/session";
import { listReservations, RESERVATION_STATUS_LABELS, reservationJoinState } from "@/server/services/reservations";
import { getSettings } from "@/server/services/settings";
import { getOwnProfile } from "@/server/services/users";
import { dateTimeJa, perMinute, shortDateTimeJa, timeJa, yen } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "通話予約", robots: { index: false } };

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const tab = sp.tab === "past" ? "past" : "upcoming";
  const user = await requirePageUser(`/mypage/reservations${tab === "past" ? "?tab=past" : ""}`);
  const [rows, settings, profile] = await Promise.all([listReservations(user.id, "customer", tab), getSettings(), getOwnProfile(user.id)]);
  const now = new Date();
  const joinWindow = settings.reservationJoinWindowMinutes;
  const freeHours = settings.reservationFreeCancelHours;
  const noShows = profile?.no_show_count ?? 0;

  // Re-render when the next join window opens (or an open one closes) so the button state stays correct.
  const nextChange = rows
    .filter((r) => r.status === "confirmed" || r.status === "in_progress")
    .flatMap((r) => [new Date(r.start_at).getTime() - joinWindow * 60_000, new Date(r.end_at).getTime()])
    .filter((t) => t > now.getTime())
    .sort((a, b) => a - b)[0];

  return (
    <PageContainer narrow>
      <PageTitle title="通話予約" back="/mypage" description="予約した通話の確認・キャンセル、予約時間になったら通話の開始ができます。" />
      <RefreshAt at={nextChange ? new Date(nextChange).toISOString() : null} />

      {noShows > 0 && (
        <p role="alert" className="mb-4 flex gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            無断キャンセルが{noShows}回記録されています。{settings.noShowLimit}回に達すると、新しい予約ができなくなります。
            {noShows >= settings.noShowLimit && "現在、新しい予約はご利用いただけません。"}
          </span>
        </p>
      )}

      <nav aria-label="予約の表示切り替え" className="mb-4 inline-flex rounded-full bg-secondary p-1 text-sm">
        {(
          [
            ["upcoming", "これからの予約"],
            ["past", "過去の予約"],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={key === "past" ? "/mypage/reservations?tab=past" : "/mypage/reservations"}
            aria-current={tab === key ? "page" : undefined}
            className={cn("rounded-full px-4 py-1.5 font-medium transition-colors", tab === key ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={tab === "upcoming" ? "これからの予約はありません" : "過去の予約はありません"}
          description={tab === "upcoming" ? "出品者のページから、話したい日時を選んで予約できます。予約の時点では料金はかかりません。" : undefined}
          action={
            tab === "upcoming" ? (
              <Button asChild className="rounded-full">
                <Link href="/creators">出品者をさがす</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-3">
          {rows.map((r) => {
            const start = new Date(r.start_at);
            const end = new Date(r.end_at);
            const state = reservationJoinState({ status: r.status, start_at: start, end_at: end }, joinWindow, now);
            const opensAt = new Date(start.getTime() - joinWindow * 60_000);
            const freeUntil = new Date(start.getTime() - freeHours * 3600_000);
            const cancellable = r.status === "pending" || r.status === "confirmed";
            const whenLabel = `${shortDateTimeJa(start)}〜${timeJa(end)}`;
            return (
              <li key={r.id} className={cn("rounded-2xl border bg-white p-4 shadow-card", state === "open" ? "border-brand/50 ring-2 ring-brand/15" : "border-border/80")}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link href={`/creators/${r.creator_slug}`} className="truncate font-bold hover:text-primary hover:underline">
                    {r.creator_name}さん
                  </Link>
                  <StatusPill tone={RESERVATION_TONE[r.status] ?? "default"}>{RESERVATION_STATUS_LABELS[r.status] ?? r.status}</StatusPill>
                  {r.is_late_cancel && <StatusPill tone="warning">直前キャンセル</StatusPill>}
                  {r.is_demo && <StatusPill>デモ</StatusPill>}
                </div>

                <p className="mt-2 flex items-center gap-2 font-heading text-lg font-bold tabular">
                  <CalendarClock className="size-5 text-primary" aria-hidden />
                  {whenLabel}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular">
                  {r.duration_minutes}分・{perMinute(r.price_per_minute)}・最大 {yen(r.price_per_minute * r.duration_minutes)}（話した分だけ請求）
                </p>

                {r.message && (
                  <p className="mt-3 flex gap-2 rounded-xl bg-secondary/70 p-3 text-xs leading-5">
                    <MessageSquareText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 whitespace-pre-line">{r.message}</span>
                  </p>
                )}
                {r.cancel_reason && <p className="mt-2 text-xs text-muted-foreground">理由：{r.cancel_reason}</p>}

                {tab === "upcoming" && (
                  <div className="mt-3 border-t border-border/60 pt-3">
                    {state === "open" ? (
                      <Button asChild variant="accent" size="lg" className="w-full rounded-full">
                        <Link href={`/checkout/${r.creator_id}?reservation=${r.id}`}>
                          <PhoneCall aria-hidden />
                          通話を開始する
                        </Link>
                      </Button>
                    ) : r.status === "pending" ? (
                      <p className="text-xs leading-5 text-muted-foreground">出品者の承認をお待ちください。開始時刻までに承認されなかった場合は、自動的に期限切れになります。</p>
                    ) : r.status === "confirmed" ? (
                      <p className="text-xs leading-5 text-muted-foreground">
                        {dateTimeJa(opensAt)} から通話を開始できます（開始{joinWindow}分前）。
                        <br />
                        {freeUntil.getTime() > now.getTime() ? `${dateTimeJa(freeUntil)} まで無料でキャンセルできます。` : "無料キャンセルの期限を過ぎています。"}
                      </p>
                    ) : null}
                    {cancellable && (
                      <div className="mt-2 flex justify-end">
                        <CancelReservationButton
                          id={r.id}
                          status={r.status}
                          startAt={start.toISOString()}
                          whenLabel={whenLabel}
                          creatorName={r.creator_name}
                          freeCancelHours={freeHours}
                        />
                      </div>
                    )}
                  </div>
                )}

                {tab === "past" && (
                  <div className="mt-3 flex justify-end border-t border-border/60 pt-3">
                    <Link href={`/creators/${r.creator_slug}`} className="text-xs font-medium text-primary hover:underline">
                      もう一度予約する
                    </Link>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <aside className="mt-8 rounded-2xl border border-border/80 bg-secondary/60 p-4 text-xs leading-6 text-muted-foreground">
        <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
          <Info className="size-4 text-primary" aria-hidden />
          予約とキャンセルについて
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>予約の時点では料金はかかりません。通話の開始時にカードの支払承認を行い、話した分だけ請求されます。</li>
          <li>承認待ちの予約は、いつでも無料でキャンセルできます。確定した予約は、開始{freeHours}時間前まで無料でキャンセルできます。</li>
          <li>
            それ以降のキャンセルにも料金はかかりませんが、直前のキャンセルとして記録されます。連絡なく予約時間に通話しなかった場合は無断キャンセルとなり、{settings.noShowLimit}回に達すると予約ができなくなります。
          </li>
        </ul>
        <Link href="/refund-policy" className="mt-2 inline-block font-medium text-primary hover:underline">
          キャンセル・返金ポリシーを見る
        </Link>
      </aside>
    </PageContainer>
  );
}
