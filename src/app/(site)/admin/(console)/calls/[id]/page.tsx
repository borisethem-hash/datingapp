import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, DemoTag, EmptyRow, JsonPreview, KeyValues, Pill } from "@/components/admin/ui";
import { CALL_EVENT_LABELS, END_REASON_LABELS, callStatus, paymentMode, paymentStatus, reportStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { getCallDetail } from "@/server/services/admin";
import { REPORT_CATEGORIES } from "@/server/services/reports";
import { dateTimeJa, durationJa, perMinute, yen } from "@/lib/format";
import { TerminateCallButton } from "../terminate-call";

export const metadata: Metadata = { title: "通話の詳細" };

const timeFmt = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const SOURCE: Record<string, string> = { livekit_webhook: "LiveKit", server: "サーバー", poll: "定期確認", demo: "デモ" };

/** Open to moderators as well (reports link here); amounts are shown to administrators only. */
export default async function AdminCallDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requirePageStaff(`/admin/calls/${encodeURIComponent(id)}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await getCallDetail(id);
  if (!c) notFound();
  const isAdmin = viewer.roles.includes("admin");
  const categories = REPORT_CATEGORIES as Record<string, string>;

  return (
    <>
      <PageTitle
        title="通話の詳細"
        description={`通話ID: ${c.id}`}
        back={isAdmin ? "/admin/calls" : "/admin/reports"}
        actions={c.live ? <TerminateCallButton callId={c.id} label={`${c.customer_nickname} さんと ${c.creator_name} さんの通話です`} /> : undefined}
      />
      <div className="grid gap-6">
        <AdminCard title="概要">
          <KeyValues
            className="lg:grid-cols-3"
            items={[
              {
                label: "状態",
                value: (
                  <>
                    <Pill value={callStatus(c.status)} />
                    <DemoTag show={c.is_demo} />
                  </>
                ),
              },
              {
                label: "出品者",
                value: (
                  <Link href={`/admin/users/${c.creator_user_id}`} className="text-primary hover:underline">
                    {c.creator_name}
                  </Link>
                ),
              },
              {
                label: "購入者",
                value: (
                  <Link href={`/admin/users/${c.customer_id}`} className="text-primary hover:underline">
                    {c.customer_nickname}
                  </Link>
                ),
              },
              { label: "申し込み", value: dateTimeJa(c.created_at) },
              { label: "通話開始", value: dateTimeJa(c.started_at) },
              { label: "終了", value: dateTimeJa(c.ended_at) },
              { label: "終了理由", value: c.end_reason ? (END_REASON_LABELS[c.end_reason] ?? c.end_reason) : "-" },
              { label: "終了した人", value: c.ended_by_name ?? "-" },
              { label: "種別", value: c.reservation_id ? "予約" : "今すぐ通話" },
              { label: "課金対象時間", value: c.billable_seconds !== null ? `${durationJa(c.billable_seconds)}（${c.billed_minutes ?? 0}分）` : "-" },
              { label: "料金・上限", value: `${perMinute(c.price_per_minute)}・最大${c.max_minutes}分` },
              ...(isAdmin
                ? [
                    { label: "確定金額", value: c.final_amount !== null ? yen(c.final_amount) : "-" },
                    { label: "運営手数料", value: c.platform_fee !== null ? `${yen(c.platform_fee)}（${(c.fee_rate_bps / 100).toFixed(2)}%）` : "-" },
                    { label: "出品者報酬", value: c.creator_earning !== null ? yen(c.creator_earning) : "-" },
                  ]
                : []),
            ]}
          />
        </AdminCard>

        {isAdmin && c.payment && (
          <AdminCard title="決済">
            <KeyValues
              className="lg:grid-cols-3"
              items={[
                {
                  label: "状態",
                  value: (
                    <span className="inline-flex gap-1.5">
                      <Pill value={paymentStatus(c.payment.status)} />
                      <Pill value={paymentMode(c.payment.mode)} />
                    </span>
                  ),
                },
                { label: "与信額", value: yen(c.payment.authorized_amount) },
                { label: "確定額", value: yen(c.payment.captured_amount) },
                { label: "返金額", value: yen(c.payment.refunded_amount) },
                { label: "領収番号", value: c.payment.receipt_number ?? "-" },
                { label: "決済ID", value: <span className="font-mono text-xs">{c.payment.provider_intent_id ?? "-"}</span> },
                ...(c.payment.failure_message ? [{ label: "エラー", value: <span className="text-destructive">{c.payment.failure_message}</span> }] : []),
              ]}
            />
          </AdminCard>
        )}

        {c.reports.length > 0 && (
          <AdminCard title="この通話への通報">
            <ul className="grid gap-2 text-sm">
              {c.reports.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <Pill value={reportStatus(r.status)} />
                  {categories[r.category] ?? r.category}
                  <span className="text-xs text-muted-foreground">{dateTimeJa(r.created_at)}</span>
                </li>
              ))}
            </ul>
          </AdminCard>
        )}

        <AdminCard title="課金対象の接続区間" description="双方の音声がつながっていた時間です。料金はこの合計から計算されます。" flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">開始</TableHead>
                <TableHead>終了</TableHead>
                <TableHead className="pr-5 text-right">長さ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {c.intervals.length === 0 && <EmptyRow colSpan={3}>接続の記録はありません</EmptyRow>}
              {c.intervals.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="pl-5 tabular">{timeFmt.format(i.started_at)}</TableCell>
                  <TableCell className="tabular">{i.ended_at ? timeFmt.format(i.ended_at) : "継続中"}</TableCell>
                  <TableCell className="pr-5 text-right tabular">{i.ended_at ? durationJa((i.ended_at.getTime() - i.started_at.getTime()) / 1000) : "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </AdminCard>

        <AdminCard title="イベント" description="入退室・音声・状態変更の記録（最大500件）" flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">日時</TableHead>
                <TableHead>内容</TableHead>
                <TableHead>対象</TableHead>
                <TableHead>記録元</TableHead>
                <TableHead className="pr-5">詳細</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {c.events.length === 0 && <EmptyRow colSpan={5} />}
              {c.events.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="pl-5 text-muted-foreground tabular">{timeFmt.format(e.occurred_at)}</TableCell>
                  <TableCell>{CALL_EVENT_LABELS[e.event_type] ?? e.event_type}</TableCell>
                  <TableCell>{e.participant_role === "customer" ? "購入者" : e.participant_role === "creator" ? "出品者" : "-"}</TableCell>
                  <TableCell className="text-muted-foreground">{SOURCE[e.source] ?? e.source}</TableCell>
                  <TableCell className="pr-5 whitespace-normal">
                    <JsonPreview value={e.payload} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </AdminCard>
      </div>
    </>
  );
}
