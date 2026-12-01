import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, History, PhoneMissed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { UserAvatar } from "@/components/common/user-avatar";
import { requirePageCreator } from "@/server/auth/session";
import { listCallHistory } from "@/server/services/calls";
import { CALL_STATUS_LABELS, LIVE_STATUSES, type CallStatus } from "@/domain/call-state";
import { dateTimeJa, durationJa, yen } from "@/lib/format";

export const metadata: Metadata = { title: "通話履歴（出品者）" };

const PER_PAGE = 20;

function tone(status: CallStatus): "success" | "warning" | "default" | "info" | "danger" {
  if (status === "completed") return "success";
  if (status === "missed" || status === "rejected") return "warning";
  if (status === "failed") return "danger";
  if (LIVE_STATUSES.includes(status)) return "info";
  return "default";
}

type Props = { searchParams: Promise<{ page?: string }> };

export default async function CreatorCallsPage({ searchParams }: Props) {
  const [user, sp] = await Promise.all([requirePageCreator("/creator/calls"), searchParams]);
  const page = Math.max(1, Math.min(500, Number.parseInt(sp.page ?? "1", 10) || 1));
  const rows = await listCallHistory(user.id, "creator", page, PER_PAGE);
  const total = rows[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const missed = rows.filter((r) => r.status === "missed").length;

  return (
    <PageContainer narrow>
      <PageTitle title="通話履歴" description="受けた通話と、応答できなかった着信の一覧です。" />

      {missed > 0 && page === 1 && (
        <p className="mb-4 flex items-start gap-2 rounded-2xl bg-warning-soft p-3 text-sm text-warning">
          <PhoneMissed className="mt-0.5 size-4 shrink-0" aria-hidden />
          最近の不在着信が{missed}件あります。受付中はこのサイトを開いたままにし、通知を許可しておくと着信に気づきやすくなります。
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={History}
          title={page > 1 ? "このページに通話はありません" : "まだ通話はありません"}
          description="ダッシュボードで「受付中」にすると、購入者から通話が届きます。"
          action={
            <Button asChild className="rounded-full">
              <Link href={page > 1 ? "/creator/calls" : "/creator/dashboard"}>{page > 1 ? "最初のページへ" : "ダッシュボードへ"}</Link>
            </Button>
          }
        />
      ) : (
        <>
          <p className="mb-2 text-xs text-muted-foreground">全{total.toLocaleString("ja-JP")}件</p>
          <ul className="grid gap-2">
            {rows.map((r) => {
              const earned = r.creator_earning ?? 0;
              return (
                <li key={r.id}>
                  <Link
                    href={`/call/${r.id}/summary`}
                    className="flex items-center gap-3 rounded-2xl border border-border/80 bg-white p-3 shadow-card transition-shadow hover:shadow-lift"
                  >
                    <UserAvatar name={r.customer_nickname} src={r.customer_avatar} className="size-10" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="truncate text-sm font-bold">{r.customer_nickname} さん</p>
                        <StatusPill tone={tone(r.status)}>{CALL_STATUS_LABELS[r.status] ?? r.status}</StatusPill>
                        {r.is_demo && <StatusPill>DEMO</StatusPill>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular">
                        {dateTimeJa(r.started_at ?? r.created_at)}
                        {r.billable_seconds ? `・${durationJa(r.billable_seconds)}` : ""}
                        {r.billed_minutes ? `（課金${r.billed_minutes}分）` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {r.status === "completed" ? (
                        <>
                          <p className="text-sm font-bold text-primary tabular">{yen(earned)}</p>
                          <p className="text-[11px] text-muted-foreground">報酬</p>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">—</p>
                      )}
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <nav className="mt-5 flex items-center justify-center gap-3 text-sm" aria-label="ページ送り">
              {page > 1 ? (
                <Button asChild variant="outline" size="sm" className="rounded-full">
                  <Link href={`/creator/calls?page=${page - 1}`}>前へ</Link>
                </Button>
              ) : (
                <span className="w-14" />
              )}
              <span className="text-muted-foreground tabular">
                {page} / {pages}
              </span>
              {page < pages ? (
                <Button asChild variant="outline" size="sm" className="rounded-full">
                  <Link href={`/creator/calls?page=${page + 1}`}>次へ</Link>
                </Button>
              ) : (
                <span className="w-14" />
              )}
            </nav>
          )}
        </>
      )}
    </PageContainer>
  );
}
