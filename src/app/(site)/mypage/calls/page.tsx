import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock, History, PhoneCall, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { requirePageUser } from "@/server/auth/session";
import { listCallHistory } from "@/server/services/calls";
import { CALL_STATUS_LABELS, isLive, isTerminal } from "@/domain/call-state";
import { CALL_TONE, paymentStatus } from "@/components/mypage/labels";
import { dateTimeJa, durationJa, perMinute, yen } from "@/lib/format";

export const metadata: Metadata = { title: "通話履歴", robots: { index: false } };

const PER_PAGE = 20;

export default async function CallHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Math.min(500, Number.parseInt(sp.page ?? "1", 10) || 1));
  const user = await requirePageUser(`/mypage/calls${page > 1 ? `?page=${page}` : ""}`);
  const rows = await listCallHistory(user.id, "customer", page, PER_PAGE);
  const total = rows[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const now = Date.now();

  return (
    <PageContainer narrow>
      <PageTitle title="通話履歴" back="/mypage" description={total > 0 ? `これまでの通話 ${total.toLocaleString("ja-JP")}件` : undefined} />

      {user.creatorId && (
        <p className="mb-4 rounded-xl bg-brand-soft p-3 text-xs text-primary">
          この画面には、あなたが購入者として申し込んだ通話が表示されます。出品者として受けた通話は
          <Link href="/creator/dashboard" className="mx-0.5 font-bold underline underline-offset-2">
            出品者メニュー
          </Link>
          で確認できます。
        </p>
      )}

      {rows.length === 0 ? (
        page > 1 ? (
          <EmptyState title="このページには履歴がありません" action={<Button asChild variant="outline"><Link href="/mypage/calls">最初のページへ</Link></Button>} />
        ) : (
          <EmptyState
            icon={History}
            title="まだ通話の履歴はありません"
            description="話してみたい出品者を見つけて、1分から気軽に通話してみましょう。"
            action={
              <Button asChild className="rounded-full">
                <Link href="/creators">話し相手をさがす</Link>
              </Button>
            }
          />
        )
      ) : (
        <ul className="grid gap-3">
          {rows.map((r) => {
            // Abandoned / not-yet-swept sessions are not "live" any more; their summary page settles them.
            const age = now - new Date(r.created_at).getTime();
            const live = isLive(r.status) && age < (r.status === "requested" || r.status === "ringing" ? 15 * 60_000 : 4 * 3600_000);
            const pay = paymentStatus(r.payment_status);
            const charged = r.final_amount ?? 0;
            const canReview = r.status === "completed" && !r.has_review && (r.payment_status === "captured" || r.payment_status === "partially_refunded");
            const href = live ? `/call/${r.id}` : `/call/${r.id}/summary`;
            return (
              <li key={r.id} className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-primary">
                    <PhoneCall className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link href={`/creators/${r.creator_slug}`} className="truncate font-bold hover:text-primary hover:underline">
                        {r.creator_name}さん
                      </Link>
                      <StatusPill tone={CALL_TONE[r.status]}>{CALL_STATUS_LABELS[r.status]}</StatusPill>
                      {r.is_demo && <StatusPill>デモ</StatusPill>}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular">
                      {dateTimeJa(r.started_at ?? r.created_at)}・{perMinute(r.price_per_minute)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-bold text-primary tabular">
                      {r.status === "completed" ? yen(charged) : isTerminal(r.status) ? yen(0) : <span className="text-xs font-medium text-muted-foreground">精算前</span>}
                    </p>
                    {r.payment_status && r.status === "completed" && r.payment_status !== "captured" && (
                      <p className="mt-0.5">
                        <StatusPill tone={pay.tone}>{pay.label}</StatusPill>
                      </p>
                    )}
                  </div>
                </div>

                {(r.billable_seconds ?? 0) > 0 && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground tabular">
                    <Clock className="size-3.5" aria-hidden />
                    通話時間 {durationJa(r.billable_seconds)}（課金 {r.billed_minutes ?? 0}分）
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                  {live ? (
                    <Button asChild size="sm" className="rounded-full">
                      <Link href={href}>通話画面に戻る</Link>
                    </Button>
                  ) : (
                    <Button asChild size="sm" variant="outline" className="rounded-full">
                      <Link href={href}>
                        詳細・通報
                        <ChevronRight aria-hidden />
                      </Link>
                    </Button>
                  )}
                  {canReview && (
                    <Button asChild size="sm" variant="ghost" className="rounded-full text-primary">
                      <Link href={`/call/${r.id}/summary#review-title`}>
                        <Star aria-hidden />
                        レビューを書く
                      </Link>
                    </Button>
                  )}
                  {r.has_review && <span className="text-xs text-muted-foreground">レビュー投稿済み</span>}
                  {!live && (
                    <Link href={`/creators/${r.creator_slug}`} className="ml-auto text-xs font-medium text-primary hover:underline">
                      もう一度話す
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="ページ送り" className="mt-6 flex items-center justify-between gap-3">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <Link href={`/mypage/calls?page=${page - 1}`} rel="prev">
                <ChevronLeft aria-hidden />
                新しい履歴
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground tabular">
            {page} / {pages}
          </span>
          {page < pages ? (
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <Link href={`/mypage/calls?page=${page + 1}`} rel="next">
                以前の履歴
                <ChevronRight aria-hidden />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </PageContainer>
  );
}
