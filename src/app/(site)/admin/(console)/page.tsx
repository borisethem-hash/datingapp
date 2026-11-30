import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Download, Flag, LifeBuoy, Scale } from "lucide-react";
import { PageTitle, StatCard, StatusPill } from "@/components/common/page";
import { NativeSelect } from "@/components/common/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, buildHref, type SearchParams } from "@/components/admin/ui";
import { SalesCharts, type SalesPoint } from "@/components/admin/sales-charts";
import { PRESETS, bucketKeys, bucketLabel, parseRange, type DashboardRange } from "@/components/admin/range";
import { paymentMode } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import {
  getCreatorFunnel,
  getCreatorRanking,
  getKpis,
  getSeries,
  getSourceConversion,
  listAppeals,
  listReportsAdmin,
  listSupportTickets,
  listVerificationQueue,
} from "@/server/services/admin";
import { durationJa, percent, yen } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "管理ダッシュボード" };

const num = (v: number | undefined) => (v ?? 0).toLocaleString("ja-JP");

/** Columns selected by getKpis() (see src/server/services/admin.ts). */
type KpiColumns = Record<
  | "total_members"
  | "new_members"
  | "creators"
  | "online_creators"
  | "active_calls"
  | "calls"
  | "call_seconds"
  | "avg_call_seconds"
  | "gmv"
  | "platform_revenue"
  | "creator_earnings"
  | "unpaid_earnings"
  | "refunds"
  | "payments_started"
  | "payments_authorized"
  | "calls_rung"
  | "calls_connected"
  | "buyers"
  | "repeat_buyers",
  number
>;

export default async function AdminDashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageStaff("/admin");
  const sp = await searchParams;
  if (!user.roles.includes("admin")) return <ModeratorOverview />;

  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const range = parseRange({ from: one("from"), to: one("to"), preset: one("preset"), g: one("g") });
  const [kpiRaw, series, ranking, sources, funnel] = await Promise.all([
    getKpis(range),
    getSeries(range),
    getCreatorRanking(range, 10),
    getSourceConversion(range),
    getCreatorFunnel(range),
  ]);

  // getKpis() spreads a Record<string, number> row, which drops the column names from its type.
  const kpi = kpiRaw as typeof kpiRaw & KpiColumns;
  const byBucket = new Map(series.map((s) => [s.bucket, s]));
  const points: SalesPoint[] = bucketKeys(range).map((key) => {
    const s = byBucket.get(key);
    return { key, label: bucketLabel(key, range.granularity), gmv: s?.gmv ?? 0, fee: s?.fee ?? 0, count: s?.calls ?? 0 };
  });
  const mode = paymentMode(kpi.mode);

  return (
    <>
      <PageTitle
        title="ダッシュボード"
        description={`${range.fromStr.replaceAll("-", "/")} 〜 ${range.toStr.replaceAll("-", "/")} の実績（日本時間）`}
        actions={
          <StatusPill tone={mode.tone}>
            決済モード: {mode.label}
          </StatusPill>
        }
      />

      <RangeSelector range={range} />

      <h2 className="mb-2 text-sm font-bold text-muted-foreground">期間の実績</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <Kpi label="流通総額（確定決済）" value={yen(kpi.gmv)} sub={`返金 ${yen(kpi.refunds)}`} />
        <Kpi label="運営収益" value={yen(kpi.platform_revenue)} sub={`決済手数料の見込み ${yen(kpi.payment_fee_estimate)}`} />
        <Kpi label="出品者報酬" value={yen(kpi.creator_earnings)} />
        <Kpi label="完了した通話" value={`${num(kpi.calls)}件`} sub={`平均 ${durationJa(kpi.avg_call_seconds)}`} />
        <Kpi label="通話時間の合計" value={durationJa(kpi.call_seconds)} />
        <Kpi label="新規会員" value={`${num(kpi.new_members)}人`} />
        <Kpi label="決済の与信成功率" value={percent(kpi.payment_success_rate)} sub={`${num(kpi.payments_authorized)} / ${num(kpi.payments_started)}件`} />
        <Kpi label="通話の接続率" value={percent(kpi.connect_rate)} sub={`${num(kpi.calls_connected)} / ${num(kpi.calls_rung)}件`} />
      </div>

      <h2 className="mb-2 text-sm font-bold text-muted-foreground">現在の状況</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi label="会員数" value={`${num(kpi.total_members)}人`} />
        <Kpi label="公開中の出品者" value={`${num(kpi.creators)}人`} sub={`オンライン ${num(kpi.online_creators)}人`} />
        <Kpi label="通話中" value={`${num(kpi.active_calls)}件`} />
        <Kpi label="未払いの出品者報酬" value={yen(kpi.unpaid_earnings)} />
        <Kpi label="リピート率（全期間）" value={percent(kpi.repeat_rate)} sub={`購入者 ${num(kpi.buyers)}人`} />
      </div>

      <AdminCard
        className="mb-6"
        title="売上と決済件数"
        description={`集計単位: ${range.granularity === "day" ? "日" : range.granularity === "week" ? "週（月曜始まり）" : "月"}`}
      >
        <SalesCharts data={points} />
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-primary">表で見る</summary>
          <Table className="mt-2">
            <TableHeader>
              <TableRow>
                <TableHead>期間</TableHead>
                <TableHead className="text-right">流通総額</TableHead>
                <TableHead className="text-right">運営収益</TableHead>
                <TableHead className="text-right">決済件数</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {points.map((p) => (
                <TableRow key={p.key}>
                  <TableCell>{p.label}</TableCell>
                  <TableCell className="text-right tabular">{yen(p.gmv)}</TableCell>
                  <TableCell className="text-right tabular">{yen(p.fee)}</TableCell>
                  <TableCell className="text-right tabular">{num(p.count)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </details>
      </AdminCard>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <AdminCard title="出品者ランキング" description="確定した決済の流通総額順" flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-5">順位</TableHead>
                <TableHead>出品者</TableHead>
                <TableHead className="text-right">流通総額</TableHead>
                <TableHead className="text-right">件数</TableHead>
                <TableHead className="pr-5 text-right">出品者報酬</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ranking.length === 0 && <EmptyRow colSpan={5} />}
              {ranking.map((r, i) => (
                <TableRow key={r.creator_id}>
                  <TableCell className="pl-5 font-bold tabular">{i + 1}</TableCell>
                  <TableCell>
                    <Link href={`/creators/${r.slug}`} className="text-primary hover:underline" target="_blank">
                      {r.display_name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular">{yen(r.gmv)}</TableCell>
                  <TableCell className="text-right tabular">{num(r.calls)}</TableCell>
                  <TableCell className="pr-5 text-right tabular">{yen(r.net)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </AdminCard>

        <AdminCard title="流入元別の成果" description="プロフィール閲覧と通話申込（UTM / 参照元）" flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">流入元</TableHead>
                <TableHead className="text-right">閲覧</TableHead>
                <TableHead className="text-right">通話申込</TableHead>
                <TableHead className="text-right">完了</TableHead>
                <TableHead className="pr-5 text-right">完了 / 閲覧</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sources.length === 0 && <EmptyRow colSpan={5} />}
              {sources.map((s) => (
                <TableRow key={s.source}>
                  <TableCell className="max-w-48 truncate pl-5">{s.source === "(direct)" ? "直接・不明" : s.source}</TableCell>
                  <TableCell className="text-right tabular">{num(s.views)}</TableCell>
                  <TableCell className="text-right tabular">{num(s.requests)}</TableCell>
                  <TableCell className="text-right tabular">{num(s.completed)}</TableCell>
                  <TableCell className="pr-5 text-right tabular">{s.views ? percent(s.completed / s.views) : "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </AdminCard>
      </div>

      <AdminCard className="mb-6" title="出品者別ファネル" description="プロフィール閲覧 → 決済開始 → 通話完了（閲覧数の多い順・上位30件）" flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">出品者</TableHead>
              <TableHead className="text-right">閲覧</TableHead>
              <TableHead className="text-right">決済開始</TableHead>
              <TableHead className="text-right">通話完了</TableHead>
              <TableHead className="text-right">決済開始率</TableHead>
              <TableHead className="pr-5 text-right">完了率</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {funnel.length === 0 && <EmptyRow colSpan={6} />}
            {funnel.map((f) => (
              <TableRow key={f.creator_id}>
                <TableCell className="pl-5">{f.display_name}</TableCell>
                <TableCell className="text-right tabular">{num(f.views)}</TableCell>
                <TableCell className="text-right tabular">{num(f.checkouts)}</TableCell>
                <TableCell className="text-right tabular">{num(f.completed)}</TableCell>
                <TableCell className="text-right tabular">{f.views ? percent(f.checkouts / f.views) : "-"}</TableCell>
                <TableCell className="pr-5 text-right tabular">{f.views ? percent(f.completed / f.views) : "-"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>

      <AdminCard
        title="データ出力"
        description="CSV（UTF-8 / BOM付き）でダウンロードします。出力操作は監査ログに記録されます。"
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/export">
              出力メニュー
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        }
      >
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["transactions", "取引"],
              ["earnings", "出品者報酬"],
              ["payouts", "出金"],
              ["users", "ユーザー"],
            ] as const
          ).map(([kind, label]) => (
            <Button key={kind} asChild variant="secondary" size="sm">
              <a href={`/api/admin/export?kind=${kind}`} download>
                <Download aria-hidden />
                {label}
              </a>
            </Button>
          ))}
        </div>
      </AdminCard>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <StatCard label={label} value={value} sub={sub} className="rounded-2xl border-border/80 p-4 shadow-card" />;
}

function RangeSelector({ range }: { range: DashboardRange }) {
  return (
    <div className="mb-6 rounded-2xl border border-border/80 bg-white p-4 shadow-card">
      <nav aria-label="期間のプリセット" className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {PRESETS.map((p) => (
          <Link
            key={p.key}
            href={buildHref("/admin", { preset: p.key })}
            aria-current={range.preset === p.key ? "page" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-sm whitespace-nowrap",
              range.preset === p.key ? "border-transparent bg-primary font-bold text-primary-foreground" : "border-border bg-white hover:bg-secondary",
            )}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <form method="get" action="/admin" className="mt-3 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-bold">
          開始日
          <Input type="date" name="from" defaultValue={range.fromStr} required className="h-10 w-40" />
        </label>
        <label className="grid gap-1 text-xs font-bold">
          終了日
          <Input type="date" name="to" defaultValue={range.toStr} required className="h-10 w-40" />
        </label>
        <label className="grid gap-1 text-xs font-bold">
          集計単位
          <NativeSelect name="g" defaultValue={range.granularity} className="w-32 [&_select]:h-10">
            <option value="day">日</option>
            <option value="week">週</option>
            <option value="month">月</option>
          </NativeSelect>
        </label>
        <Button type="submit" variant="outline">
          表示
        </Button>
      </form>
    </div>
  );
}

async function ModeratorOverview() {
  const [reports, queue, appeals, tickets] = await Promise.all([
    listReportsAdmin("open"),
    listVerificationQueue(),
    listAppeals(),
    listSupportTickets(),
  ]);
  const items = [
    { href: "/admin/reports", label: "未対応の通報", count: reports.length, icon: Flag },
    { href: "/admin/creators", label: "審査待ちの出品者", count: queue.filter((q) => q.creator_status === "pending_review").length, icon: BadgeCheck },
    { href: "/admin/reports?tab=appeals", label: "未対応の異議申し立て", count: appeals.filter((a) => a.status === "open").length, icon: Scale },
    { href: "/admin/support", label: "未対応のお問い合わせ", count: tickets.filter((t) => t.status === "open").length, icon: LifeBuoy },
  ];
  return (
    <>
      <PageTitle title="ダッシュボード" description="対応が必要な項目の件数です。" />
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            className="group flex items-center gap-4 rounded-2xl border border-border/80 bg-white p-5 shadow-card transition-shadow hover:shadow-lift"
          >
            <span className={cn("grid size-11 place-items-center rounded-xl", i.count > 0 ? "bg-warning-soft text-warning" : "bg-secondary text-muted-foreground")}>
              <i.icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-muted-foreground">{i.label}</span>
              <span className="block text-2xl font-bold tabular">{i.count.toLocaleString("ja-JP")}件</span>
            </span>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        ))}
      </div>
    </>
  );
}
