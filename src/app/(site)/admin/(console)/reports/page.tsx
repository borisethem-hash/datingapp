import type { Metadata } from "next";
import Link from "next/link";
import { Gavel, MessageSquareWarning } from "lucide-react";
import { PageTitle } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { AdminCard, FilterLinks, Pill, buildHref, enumParam, type SearchParams } from "@/components/admin/ui";
import { REPORT_STATUS_KEYS, appealStatus, reportStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listAppeals, listReportsAdmin } from "@/server/services/admin";
import { MODERATION_LABELS, REPORT_CATEGORIES, type ModerationAction } from "@/server/services/reports";
import { dateTimeJa } from "@/lib/format";
import { ModerationDialog } from "../users/user-actions";
import { listHiddenReviews } from "@/server/services/reviews";
import { AppealButtons, HideReviewButton, ReportStatusDialog, RestoreReviewButton } from "./report-actions";

export const metadata: Metadata = { title: "通報・異議申し立て" };

const STATUS_FILTERS = [...REPORT_STATUS_KEYS, "all"] as const;
// Profile hiding depends on the target's creator state, so it is offered on the user detail page only.
const MOD_ACTIONS: ModerationAction[] = ["warning", "suspend", "ban"];

export default async function AdminReportsPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/reports");
  const sp = await searchParams;
  const tab = enumParam(sp.tab, ["reports", "appeals", "reviews"] as const) ?? "reports";

  return (
    <>
      <PageTitle title="通報・異議申し立て" description="ユーザーからの通報と、利用停止に対する異議申し立てに対応します。" />
      <FilterLinks
        label="表示切り替え"
        items={[
          { label: "通報", href: "/admin/reports", active: tab === "reports" },
          { label: "異議申し立て", href: "/admin/reports?tab=appeals", active: tab === "appeals" },
          { label: "非公開レビュー", href: "/admin/reports?tab=reviews", active: tab === "reviews" },
        ]}
      />
      {tab === "reports" ? <ReportsView status={enumParam(sp.status, STATUS_FILTERS) ?? "open"} /> : tab === "appeals" ? <AppealsView /> : <HiddenReviewsView />}
    </>
  );
}

async function ReportsView({ status }: { status: (typeof STATUS_FILTERS)[number] }) {
  const rows = await listReportsAdmin(status === "all" ? undefined : status);
  const categories = REPORT_CATEGORIES as Record<string, string>;
  return (
    <>
      <FilterLinks
        label="状態で絞り込み"
        items={STATUS_FILTERS.map((s) => ({
          label: s === "all" ? "すべて" : reportStatus(s).label,
          href: buildHref("/admin/reports", { status: s === "open" ? null : s }),
          active: status === s,
        }))}
      />
      {rows.length === 0 ? (
        <EmptyState icon={MessageSquareWarning} title="該当する通報はありません" />
      ) : (
        <div className="grid gap-3">
          {rows.map((r) => (
            <AdminCard key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill value={reportStatus(r.status)} />
                    <span className="font-bold">{categories[r.category] ?? r.category}</span>
                    <span className="text-xs text-muted-foreground">{dateTimeJa(r.created_at)}</span>
                  </div>
                  <p className="mt-1 text-sm">
                    <span className="text-muted-foreground">通報者:</span> {r.reporter}
                    <span className="mx-2 text-border">|</span>
                    <span className="text-muted-foreground">対象:</span>{" "}
                    <Link href={`/admin/users/${r.target_user_id}`} className="font-medium text-primary hover:underline">
                      {r.target}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {r.call_session_id && (
                      <Link href={`/admin/calls/${r.call_session_id}`} className="mr-2 text-primary hover:underline">
                        通話の記録を確認
                      </Link>
                    )}
                    {r.review_id && <>レビューID: {r.review_id}</>}
                  </p>
                  {r.attachments > 0 && (
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-muted-foreground">添付画像:</span>
                      {Array.from({ length: r.attachments }, (_, i) => (
                        <a
                          key={i}
                          href={`/api/admin/reports/${r.id}/evidence/${i + 1}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-full border px-2 py-0.5 font-medium text-primary hover:bg-secondary"
                        >
                          画像{i + 1}
                        </a>
                      ))}
                    </p>
                  )}
                  {r.attachments_purged && <p className="mt-1 text-xs text-muted-foreground">添付画像は保存期間の経過により削除済みです。</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <ReportStatusDialog reportId={r.id} status={r.status} resolution={r.resolution} />
                  {r.review_id && (r.status === "open" || r.status === "in_review") && <HideReviewButton reviewId={r.review_id} reportId={r.id} />}
                  {(r.status === "open" || r.status === "in_review") && (
                    <ModerationDialog
                      userId={r.target_user_id}
                      nickname={r.target}
                      labels={MODERATION_LABELS}
                      allowed={MOD_ACTIONS}
                      reportId={r.id}
                      trigger={
                        <Button size="sm">
                          <Gavel aria-hidden />
                          措置
                        </Button>
                      }
                    />
                  )}
                </div>
              </div>
              {r.detail && <p className="mt-3 rounded-xl bg-secondary p-3 text-sm whitespace-pre-wrap">{r.detail}</p>}
              {r.resolution && (
                <p className="mt-2 text-sm">
                  <span className="text-xs font-bold text-muted-foreground">対応メモ: </span>
                  {r.resolution}
                </p>
              )}
            </AdminCard>
          ))}
          {rows.length >= 200 && <p className="text-xs text-muted-foreground">最新の200件を表示しています。</p>}
        </div>
      )}
    </>
  );
}

async function HiddenReviewsView() {
  const rows = await listHiddenReviews();
  if (rows.length === 0) return <EmptyState title="非公開のレビューはありません" />;
  return (
    <div className="grid gap-3">
      {rows.map((r) => (
        <AdminCard key={r.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 text-sm">
              <p>
                <span className="font-bold">評価 {r.rating} / 5</span>
                <span className="ml-2 text-xs text-muted-foreground">投稿 {dateTimeJa(r.created_at)}・非公開 {dateTimeJa(r.updated_at)}</span>
              </p>
              <p className="mt-0.5">
                <Link href={`/admin/users/${r.customer_id}`} className="text-primary hover:underline">
                  {r.nickname}
                </Link>
                <span className="mx-1 text-muted-foreground">→</span>
                <Link href={`/creators/${r.creator_slug}`} target="_blank" rel="noopener" className="text-primary hover:underline">
                  {r.creator_name}
                </Link>
              </p>
            </div>
            <RestoreReviewButton reviewId={r.id} />
          </div>
          {r.body && <p className="mt-3 rounded-xl bg-secondary p-3 text-sm whitespace-pre-wrap">{r.body}</p>}
        </AdminCard>
      ))}
    </div>
  );
}

async function AppealsView() {
  const rows = await listAppeals();
  if (rows.length === 0) return <EmptyState title="異議申し立てはありません" />;
  return (
    <div className="grid gap-3">
      {rows.map((a) => (
        <AdminCard key={a.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Pill value={appealStatus(a.status)} />
              <Link href={`/admin/users/${a.user_id}`} className="font-bold text-primary hover:underline">
                {a.nickname}
              </Link>
              <span className="text-xs text-muted-foreground">{dateTimeJa(a.created_at)}</span>
            </div>
            {a.status === "open" && <AppealButtons appealId={a.id} nickname={a.nickname} />}
          </div>
          <p className="mt-3 rounded-xl bg-secondary p-3 text-sm whitespace-pre-wrap">{a.body}</p>
        </AdminCard>
      ))}
    </div>
  );
}
