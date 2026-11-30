import type { Metadata } from "next";
import { EyeOff, MessageSquareText, Star } from "lucide-react";
import { PageContainer, PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { Stars } from "@/components/creators/rating";
import { ReviewReportButton } from "@/components/safety/review-report-button";
import { Panel } from "@/components/creator/status";
import { requirePageCreator } from "@/server/auth/session";
import { listCreatorReviews } from "@/server/services/reviews";
import { dateJa } from "@/lib/format";

export const metadata: Metadata = { title: "レビュー（出品者）" };

export default async function CreatorReviewsPage() {
  const user = await requirePageCreator("/creator/reviews");
  const reviews = await listCreatorReviews(user.creatorId);
  const published = reviews.filter((r) => r.status === "published");
  const count = published.length;
  const avg = count > 0 ? published.reduce((a, r) => a + r.rating, 0) / count : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: published.filter((r) => r.rating === n).length }));

  return (
    <PageContainer narrow>
      <PageTitle title="レビュー" description="通話・決済が完了した購入者から届いたレビューです。公開ページにも表示されます。" />

      {reviews.length === 0 ? (
        <EmptyState icon={MessageSquareText} title="まだレビューはありません" description="通話が完了すると、購入者がレビューを投稿できるようになります。" />
      ) : (
        <div className="grid gap-5">
          <Panel labelledBy="summary-title" className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
            <h2 id="summary-title" className="sr-only">
              評価の概要
            </h2>
            <div className="text-center sm:pr-4">
              <p className="font-heading text-4xl font-bold tabular">{count > 0 ? avg.toFixed(1) : "—"}</p>
              <Stars value={avg} />
              <p className="mt-1 text-xs text-muted-foreground">公開中のレビュー {count}件</p>
            </div>
            <ul className="grid gap-1.5" aria-label="評価の分布">
              {dist.map(({ n, c }) => (
                <li key={n} className="flex items-center gap-2 text-xs">
                  <span className="inline-flex w-8 shrink-0 items-center gap-0.5 tabular">
                    <Star className="size-3 fill-highlight text-highlight" aria-hidden />
                    {n}
                  </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
                    <span className="block h-full rounded-full bg-highlight" style={{ width: `${count ? (c / count) * 100 : 0}%` }} />
                  </span>
                  <span className="w-8 shrink-0 text-right text-muted-foreground tabular">
                    {c}
                    <span className="sr-only">件</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>

          <ul className="grid gap-3">
            {reviews.map((r) => (
              <li key={r.id} className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars value={r.rating} size="size-3.5" />
                  <span className="text-xs text-muted-foreground">
                    {r.nickname} さん・{dateJa(r.created_at)}
                  </span>
                  {r.status === "hidden" && (
                    <StatusPill tone="warning">
                      <EyeOff className="mr-1 size-3" aria-hidden />
                      運営により非表示
                    </StatusPill>
                  )}
                </div>
                {r.body ? (
                  <p className="mt-2 text-sm whitespace-pre-wrap">{r.body}</p>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">（コメントなし）</p>
                )}
                {r.status === "published" && (
                  <div className="mt-2 flex justify-end">
                    <ReviewReportButton reviewId={r.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageContainer>
  );
}
