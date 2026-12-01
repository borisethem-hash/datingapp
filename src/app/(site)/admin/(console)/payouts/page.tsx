import type { Metadata } from "next";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, FilterLinks, Pill, buildHref, enumParam, type SearchParams } from "@/components/admin/ui";
import { EARNING_STATUS_KEYS, earningStatus, paymentMode, payoutStatus } from "@/components/admin/labels";
import { RunPayoutsButton } from "@/components/admin/run-payouts-button";
import { requirePageStaff } from "@/server/auth/session";
import { listEarningsAdmin, listPayoutsAdmin } from "@/server/services/admin";
import { getSettings } from "@/server/services/settings";
import { dateJa, dateTimeJa, yen } from "@/lib/format";
import { ResolvePayoutButtons } from "./resolve-payout";

export const metadata: Metadata = { title: "報酬・出金" };

export default async function AdminPayoutsPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/payouts", { adminOnly: true });
  const sp = await searchParams;
  const tab = enumParam(sp.tab, ["payouts", "earnings"] as const) ?? "payouts";
  const settings = await getSettings();

  return (
    <>
      <PageTitle
        title="報酬・出金"
        description={`報酬は通話確定から${settings.payoutHoldDays}日間保留された後に出金可能になり、${yen(settings.minPayoutAmount)}以上で出金されます。`}
        actions={<RunPayoutsButton />}
      />
      <FilterLinks
        label="表示切り替え"
        items={[
          { label: "出金", href: "/admin/payouts", active: tab === "payouts" },
          { label: "出品者報酬", href: "/admin/payouts?tab=earnings", active: tab === "earnings" },
        ]}
      />
      {tab === "payouts" ? <PayoutsView /> : <EarningsView status={enumParam(sp.status, EARNING_STATUS_KEYS)} />}
    </>
  );
}

async function PayoutsView() {
  const rows = await listPayoutsAdmin();
  return (
    <AdminCard flush>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">作成日時</TableHead>
            <TableHead>出品者</TableHead>
            <TableHead>状態</TableHead>
            <TableHead>モード</TableHead>
            <TableHead className="text-right">金額</TableHead>
            <TableHead>着金予定日</TableHead>
            <TableHead className="pr-5">Payout ID</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <EmptyRow colSpan={7}>出金はまだありません</EmptyRow>}
          {rows.map((p) => (
            <TableRow key={p.id}>
              <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(p.created_at)}</TableCell>
              <TableCell>{p.creator_name}</TableCell>
              <TableCell>
                <Pill value={payoutStatus(p.status)} />
                {p.failure_message && (
                  <p className="mt-0.5 max-w-56 truncate text-xs text-destructive" title={p.failure_message}>
                    {p.failure_message}
                  </p>
                )}
              </TableCell>
              <TableCell>
                <Pill value={paymentMode(p.mode)} />
              </TableCell>
              <TableCell className="text-right tabular">{yen(p.amount)}</TableCell>
              <TableCell>{p.arrival_date ? dateJa(p.arrival_date) : "-"}</TableCell>
              <TableCell className="pr-5 font-mono text-xs text-muted-foreground">
                {p.needs_review ? <ResolvePayoutButtons payoutId={p.id} label={`${p.creator_name} さんへの${yen(p.amount)}`} /> : (p.provider_payout_id ?? "-")}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminCard>
  );
}

async function EarningsView({ status }: { status: string | undefined }) {
  const rows = await listEarningsAdmin(status);
  return (
    <>
      <FilterLinks
        label="状態で絞り込み"
        items={[
          { label: "すべて", href: "/admin/payouts?tab=earnings", active: !status },
          ...EARNING_STATUS_KEYS.map((s) => ({ label: earningStatus(s).label, href: buildHref("/admin/payouts", { tab: "earnings", status: s }), active: status === s })),
        ]}
      />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">発生日時</TableHead>
              <TableHead>出品者</TableHead>
              <TableHead>状態</TableHead>
              <TableHead>モード</TableHead>
              <TableHead className="text-right">売上</TableHead>
              <TableHead className="text-right">運営手数料</TableHead>
              <TableHead className="text-right">出品者報酬</TableHead>
              <TableHead className="text-right">取消</TableHead>
              <TableHead className="pr-5">保留期限</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={9} />}
            {rows.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(e.created_at)}</TableCell>
                <TableCell>{e.creator_name}</TableCell>
                <TableCell>
                  <Pill value={earningStatus(e.status)} />
                </TableCell>
                <TableCell>
                  <Pill value={paymentMode(e.mode)} />
                </TableCell>
                <TableCell className="text-right tabular">{yen(e.gross_amount)}</TableCell>
                <TableCell className="text-right tabular">{yen(e.platform_fee)}</TableCell>
                <TableCell className="text-right tabular">{yen(e.net_amount)}</TableCell>
                <TableCell className="text-right tabular">{e.reversed_amount ? yen(e.reversed_amount) : "-"}</TableCell>
                <TableCell className="pr-5 text-muted-foreground">{e.hold_until ? dateTimeJa(e.hold_until) : "-"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
    </>
  );
}
