import type { Metadata } from "next";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, FilterLinks, Pill, buildHref, enumParam, type SearchParams } from "@/components/admin/ui";
import { PAYMENT_STATUS_KEYS, paymentMode, paymentStatus, refundStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listPaymentsAdmin, listRefundsAdmin } from "@/server/services/admin";
import { dateTimeJa, yen } from "@/lib/format";
import { RefundDialog } from "./refund-dialog";

export const metadata: Metadata = { title: "決済・返金" };

const QUICK = ["captured", "authorized", "partially_refunded", "refunded", "failed", "capture_failed", "disputed"] as const;

export default async function AdminPaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageStaff("/admin/payments", { adminOnly: true });
  const sp = await searchParams;
  const tab = enumParam(sp.tab, ["payments", "refunds"] as const) ?? "payments";
  const canRefund = user.roles.includes("admin");

  return (
    <>
      <PageTitle title="決済・返金" description="決済は最新200件を表示しています。金額はすべて税込・円です。" />
      <FilterLinks
        label="表示切り替え"
        items={[
          { label: "決済", href: "/admin/payments", active: tab === "payments" },
          { label: "返金履歴", href: "/admin/payments?tab=refunds", active: tab === "refunds" },
        ]}
      />
      {tab === "payments" ? <PaymentsView status={enumParam(sp.status, PAYMENT_STATUS_KEYS)} canRefund={canRefund} /> : <RefundsView />}
    </>
  );
}

async function PaymentsView({ status, canRefund }: { status: string | undefined; canRefund: boolean }) {
  const rows = await listPaymentsAdmin(status);
  return (
    <>
      <FilterLinks
        label="状態で絞り込み"
        items={[
          { label: "すべて", href: "/admin/payments", active: !status },
          ...QUICK.map((s) => ({ label: paymentStatus(s).label, href: buildHref("/admin/payments", { status: s }), active: status === s })),
        ]}
      />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">日時</TableHead>
              <TableHead>領収番号</TableHead>
              <TableHead>出品者</TableHead>
              <TableHead>購入者</TableHead>
              <TableHead>状態</TableHead>
              <TableHead>モード</TableHead>
              <TableHead className="text-right">与信額</TableHead>
              <TableHead className="text-right">確定額</TableHead>
              <TableHead className="text-right">返金額</TableHead>
              <TableHead>決済ID</TableHead>
              <TableHead className="pr-5">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={11} />}
            {rows.map((p) => {
              const refundable = p.captured_amount - p.refunded_amount;
              const showRefund = canRefund && ["captured", "partially_refunded"].includes(p.status) && refundable > 0;
              return (
                <TableRow key={p.id}>
                  <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(p.created_at)}</TableCell>
                  <TableCell className="font-mono text-xs">{p.receipt_number ?? "-"}</TableCell>
                  <TableCell>{p.creator_name}</TableCell>
                  <TableCell>{p.customer_nickname}</TableCell>
                  <TableCell>
                    <Pill value={paymentStatus(p.status)} />
                    {p.failure_message && (
                      <p className="mt-0.5 max-w-48 truncate text-xs text-destructive" title={p.failure_message}>
                        {p.failure_message}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <Pill value={paymentMode(p.mode)} />
                  </TableCell>
                  <TableCell className="text-right tabular">{yen(p.authorized_amount)}</TableCell>
                  <TableCell className="text-right tabular">{yen(p.captured_amount)}</TableCell>
                  <TableCell className="text-right tabular">{p.refunded_amount ? yen(p.refunded_amount) : "-"}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground" title={p.provider_intent_id ?? undefined}>
                    {p.provider_intent_id ? `${p.provider_intent_id.slice(0, 14)}…` : "-"}
                  </TableCell>
                  <TableCell className="pr-5">
                    {showRefund ? (
                      <RefundDialog paymentId={p.id} refundable={refundable} label={`${p.customer_nickname} さん → ${p.creator_name} さん（${p.receipt_number ?? "領収番号なし"}）`} />
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </AdminCard>
    </>
  );
}

async function RefundsView() {
  const rows = await listRefundsAdmin();
  return (
    <AdminCard flush>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">日時</TableHead>
            <TableHead>領収番号</TableHead>
            <TableHead>状態</TableHead>
            <TableHead className="text-right">返金額</TableHead>
            <TableHead className="text-right">出品者報酬の取消</TableHead>
            <TableHead className="pr-5">理由</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <EmptyRow colSpan={6}>返金履歴はありません</EmptyRow>}
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(r.created_at)}</TableCell>
              <TableCell className="font-mono text-xs">{r.receipt_number ?? r.payment_id.slice(0, 8)}</TableCell>
              <TableCell>
                <Pill value={refundStatus(r.status)} />
                {r.failure_message && (
                  <p className="mt-0.5 max-w-48 truncate text-xs text-destructive" title={r.failure_message}>
                    {r.failure_message}
                  </p>
                )}
              </TableCell>
              <TableCell className="text-right tabular">{yen(r.amount)}</TableCell>
              <TableCell className="text-right tabular">{yen(r.creator_reversal_amount)}</TableCell>
              <TableCell className="max-w-96 min-w-48 pr-5 whitespace-normal">{r.reason}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminCard>
  );
}
