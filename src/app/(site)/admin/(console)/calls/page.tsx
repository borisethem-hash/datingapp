import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, DemoTag, EmptyRow, FilterLinks, Pagination, Pill, buildHref, enumParam, pageParam, type SearchParams } from "@/components/admin/ui";
import { CALL_STATUS_KEYS, END_REASON_LABELS, callStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listCallsAdmin } from "@/server/services/admin";
import { dateTimeJa, durationJa, yen } from "@/lib/format";

export const metadata: Metadata = { title: "通話一覧" };

const QUICK = ["active", "completed", "missed", "rejected", "cancelled", "failed"] as const;

export default async function AdminCallsPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/calls", { adminOnly: true });
  const sp = await searchParams;
  const status = enumParam(sp.status, CALL_STATUS_KEYS);
  const page = pageParam(sp.page);
  const rows = await listCallsAdmin(status, page);
  const total = rows[0]?.total ?? 0;

  return (
    <>
      <PageTitle title="通話" description="すべての通話セッションです（新しい順）。" />
      <FilterLinks
        label="状態で絞り込み"
        items={[
          { label: "すべて", href: "/admin/calls", active: !status },
          ...QUICK.map((s) => ({ label: callStatus(s).label, href: buildHref("/admin/calls", { status: s }), active: status === s })),
        ]}
      />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">日時</TableHead>
              <TableHead>出品者</TableHead>
              <TableHead>購入者</TableHead>
              <TableHead>状態</TableHead>
              <TableHead className="text-right">課金対象時間</TableHead>
              <TableHead className="text-right">確定金額</TableHead>
              <TableHead>終了理由</TableHead>
              <TableHead className="pr-5">通話ID</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={8} />}
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(c.created_at)}</TableCell>
                <TableCell>
                  {c.creator_name}
                  <DemoTag show={c.is_demo} />
                </TableCell>
                <TableCell>{c.customer_nickname}</TableCell>
                <TableCell>
                  <Pill value={callStatus(c.status)} />
                </TableCell>
                <TableCell className="text-right tabular">{c.billable_seconds !== null ? durationJa(c.billable_seconds) : "-"}</TableCell>
                <TableCell className="text-right tabular">{c.final_amount !== null ? yen(c.final_amount) : "-"}</TableCell>
                <TableCell className="text-muted-foreground">{c.end_reason ? (END_REASON_LABELS[c.end_reason] ?? c.end_reason) : "-"}</TableCell>
                <TableCell className="pr-5">
                  <Link href={`/admin/calls/${c.id}`} className="font-mono text-xs text-primary hover:underline" title={c.id}>
                    {c.id.slice(0, 8)}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
      <Pagination base="/admin/calls" params={{ status }} page={page} total={total} perPage={50} />
    </>
  );
}
