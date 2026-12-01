import type { Metadata } from "next";
import { PageTitle, StatusPill } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, FilterLinks, buildHref, enumParam, type SearchParams } from "@/components/admin/ui";
import { reservationTone } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listReservationsAdmin } from "@/server/services/admin";
import { RESERVATION_STATUS_LABELS } from "@/server/services/reservations";
import { dateTimeJa, perMinute, yen } from "@/lib/format";
import { CancelReservationButton } from "./cancel-reservation";

export const metadata: Metadata = { title: "予約一覧" };

const GROUPS = {
  upcoming: ["pending", "confirmed", "in_progress"],
  done: ["completed"],
  cancelled: ["rejected", "cancelled_by_customer", "cancelled_by_creator", "cancelled_by_admin", "expired"],
  no_show: ["no_show_customer", "no_show_creator"],
} as const;
const GROUP_LABELS: Record<keyof typeof GROUPS, string> = {
  upcoming: "予定・進行中",
  done: "完了",
  cancelled: "キャンセル・期限切れ",
  no_show: "無断キャンセル・不在",
};
const KEYS = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

export default async function AdminReservationsPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/reservations", { adminOnly: true });
  const sp = await searchParams;
  const group = enumParam(sp.group, KEYS);
  const all = await listReservationsAdmin();
  const rows = group ? all.filter((r) => (GROUPS[group] as readonly string[]).includes(r.status)) : all;

  return (
    <>
      <PageTitle title="予約" description="開始日時の新しい順に最大200件を表示しています。" />
      <FilterLinks
        label="状態で絞り込み"
        items={[
          { label: "すべて", href: "/admin/reservations", active: !group, count: all.length },
          ...KEYS.map((k) => ({
            label: GROUP_LABELS[k],
            href: buildHref("/admin/reservations", { group: k }),
            active: group === k,
            count: all.filter((r) => (GROUPS[k] as readonly string[]).includes(r.status)).length,
          })),
        ]}
      />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">開始日時</TableHead>
              <TableHead>出品者</TableHead>
              <TableHead>購入者</TableHead>
              <TableHead className="text-right">時間</TableHead>
              <TableHead className="text-right">料金</TableHead>
              <TableHead className="text-right">上限金額</TableHead>
              <TableHead>状態</TableHead>
              <TableHead className="pr-5">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={8} />}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-5">{dateTimeJa(r.start_at)}</TableCell>
                <TableCell>{r.creator_name}</TableCell>
                <TableCell>{r.customer_nickname}</TableCell>
                <TableCell className="text-right tabular">{r.duration_minutes}分</TableCell>
                <TableCell className="text-right tabular">{perMinute(r.price_per_minute)}</TableCell>
                <TableCell className="text-right tabular">{yen(r.price_per_minute * r.duration_minutes)}</TableCell>
                <TableCell>
                  <StatusPill tone={reservationTone(r.status)}>{RESERVATION_STATUS_LABELS[r.status] ?? r.status}</StatusPill>
                </TableCell>
                <TableCell className="pr-5">
                  {r.status === "pending" || r.status === "confirmed" ? (
                    <CancelReservationButton id={r.id} label={`${dateTimeJa(r.start_at)}・${r.customer_nickname} さん → ${r.creator_name} さん`} />
                  ) : (
                    <span className="text-xs text-muted-foreground">-</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
    </>
  );
}
