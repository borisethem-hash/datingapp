import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Wallet } from "lucide-react";
import { PageContainer, PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { EARNING_STATUS, Panel } from "@/components/creator/status";
import { EarningsChart, type DailyPoint } from "@/components/creator/earnings-chart";
import { requirePageCreator } from "@/server/auth/session";
import { dailyEarningsSeries, getEarningsSummary, listEarnings } from "@/server/services/earnings";
import { getSettings } from "@/server/services/settings";
import { addDays, jstDateString } from "@/domain/time";
import { dateJa, dateTimeJa, durationJa, yen } from "@/lib/format";

export const metadata: Metadata = { title: "売上" };

const DAYS = 30;

export default async function CreatorEarningsPage() {
  const user = await requirePageCreator("/creator/earnings");
  const [summary, earnings, series, settings] = await Promise.all([
    getEarningsSummary(user.creatorId),
    listEarnings(user.creatorId, 50),
    dailyEarningsSeries(user.creatorId, DAYS),
    getSettings(),
  ]);

  const today = jstDateString(new Date());
  const byDay = new Map(series.map((s) => [s.day, s]));
  const chart: DailyPoint[] = Array.from({ length: DAYS }, (_, i) => {
    const day = addDays(today, i - (DAYS - 1));
    const s = byDay.get(day);
    return { day, gross: Number(s?.gross ?? 0), net: Number(s?.net ?? 0), calls: Number(s?.calls ?? 0) };
  });
  const periodNet = chart.reduce((a, d) => a + d.net, 0);
  const waiting = summary.ledger.pending + summary.ledger.held;

  return (
    <PageContainer>
      <PageTitle title="売上" description={`報酬は通話から${settings.payoutHoldDays}日間の確定期間を経て出金可能になります。`} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2 rounded-2xl bg-brand-gradient p-4 text-white shadow-lift md:col-span-1">
          <p className="text-xs opacity-90">今月の報酬</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular">{yen(summary.month_net)}</p>
          <p className="mt-0.5 text-xs opacity-90 tabular">今日 {yen(summary.today_net)}</p>
        </div>
        <div className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
          <p className="text-xs text-muted-foreground">出金可能</p>
          <p className="mt-1 font-heading text-xl font-bold tabular">{yen(summary.ledger.available)}</p>
        </div>
        <div className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
          <p className="text-xs text-muted-foreground">確定待ち</p>
          <p className="mt-1 font-heading text-xl font-bold tabular">{yen(waiting)}</p>
          {summary.nextReleaseAt && <p className="text-[11px] text-muted-foreground">次回確定 {dateJa(summary.nextReleaseAt)}</p>}
        </div>
        <div className="col-span-2 rounded-2xl border border-border/80 bg-white p-4 shadow-card md:col-span-1">
          <p className="text-xs text-muted-foreground">累計報酬</p>
          <p className="mt-1 font-heading text-xl font-bold tabular">{yen(summary.total_net)}</p>
          <p className="text-[11px] text-muted-foreground tabular">
            {summary.call_count.toLocaleString("ja-JP")}件・{durationJa(summary.call_seconds)}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel labelledBy="chart-title" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="chart-title" className="text-base font-bold">
              日別の報酬（過去{DAYS}日）
            </h2>
            <p className="text-sm text-muted-foreground">
              合計 <strong className="text-foreground tabular">{yen(periodNet)}</strong>
            </p>
          </div>
          <EarningsChart data={chart} />
        </Panel>

        <Panel labelledBy="breakdown-title">
          <h2 id="breakdown-title" className="mb-3 text-base font-bold">
            累計の内訳
          </h2>
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">通話料金の合計</dt>
              <dd className="tabular">{yen(summary.total_gross)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">手数料</dt>
              <dd className="tabular">−{yen(summary.total_fee)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t pt-2 font-bold">
              <dt>報酬</dt>
              <dd className="text-primary tabular">{yen(summary.total_net)}</dd>
            </div>
            <div className="mt-2 flex justify-between gap-3">
              <dt className="text-muted-foreground">出金処理中</dt>
              <dd className="tabular">{yen(summary.ledger.processing)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">出金済み</dt>
              <dd className="tabular">{yen(summary.ledger.paid)}</dd>
            </div>
          </dl>
          <Link href="/creator/payouts" className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-primary">
            出金の状況を見る <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Panel>
      </div>

      <section aria-labelledby="list-title" className="mt-6">
        <h2 id="list-title" className="mb-3 text-lg font-bold">
          売上明細
        </h2>
        {earnings.length === 0 ? (
          <EmptyState icon={Wallet} title="まだ売上はありません" description="通話が完了すると、ここに報酬が記録されます。" />
        ) : (
          <ul className="grid gap-2">
            {earnings.map((e) => {
              const st = EARNING_STATUS[e.status] ?? { label: e.status, tone: "default" as const };
              const net = e.net_amount - e.reversed_amount;
              return (
                <li key={e.id} className="rounded-2xl border border-border/80 bg-white p-3 shadow-card">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold">{e.customer_nickname} さん</p>
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                        {e.mode !== "live" && <StatusPill>{e.mode === "demo" ? "DEMO" : "テスト"}</StatusPill>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular">
                        {dateTimeJa(e.created_at)}
                        {e.billed_minutes ? `・${e.billed_minutes}分` : ""}
                        {e.status === "held" && e.hold_until ? `・${dateJa(e.hold_until)}に確定` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-bold text-primary tabular">{yen(net)}</p>
                      <p className="text-[11px] text-muted-foreground tabular">
                        {yen(e.gross_amount)} − 手数料{yen(e.platform_fee + e.payment_fee)}
                        {e.reversed_amount > 0 ? ` − 返金${yen(e.reversed_amount)}` : ""}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {earnings.length >= 50 && <p className="mt-3 text-center text-xs text-muted-foreground">最新の50件を表示しています。</p>}
      </section>
    </PageContainer>
  );
}
