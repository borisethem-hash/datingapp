import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, FilterLinks, Pill, buildHref, enumParam, type SearchParams } from "@/components/admin/ui";
import { identityStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { countOpenIdentity, listIdentityQueue } from "@/server/services/identity";
import { getSettings } from "@/server/services/settings";
import { DOCUMENT_LABELS } from "@/domain/identity";
import { dateTimeJa } from "@/lib/format";

export const metadata: Metadata = { title: "本人確認" };

const STATUSES = ["submitted", "approved", "rejected"] as const;

export default async function AdminIdentityPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/identity");
  const sp = await searchParams;
  const status = enumParam(sp.status, STATUSES) ?? "submitted";
  const [rows, open, settings] = await Promise.all([listIdentityQueue(status), countOpenIdentity(), getSettings()]);

  return (
    <>
      <PageTitle
        title="本人確認"
        description={`提出された本人確認書類を確認します。書類の閲覧はすべて監査ログに記録され、画像は審査完了から${settings.identityImageRetentionDays}日で自動削除されます。`}
      />
      <FilterLinks
        label="状態で絞り込み"
        items={STATUSES.map((s) => ({
          label: identityStatus(s).label,
          href: buildHref("/admin/identity", { status: s === "submitted" ? null : s }),
          active: status === s,
          count: s === "submitted" ? open : undefined,
        }))}
      />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">提出日時</TableHead>
              <TableHead>会員</TableHead>
              <TableHead>書類</TableHead>
              <TableHead>状態</TableHead>
              <TableHead>審査</TableHead>
              <TableHead className="pr-5">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={6}>{status === "submitted" ? "確認待ちの書類はありません" : "該当する申請はありません"}</EmptyRow>}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(r.created_at)}</TableCell>
                <TableCell>
                  <Link href={`/admin/users/${r.user_id}`} className="font-medium text-primary hover:underline">
                    {r.nickname}
                  </Link>
                  {r.creator_slug && <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[11px] font-bold text-primary">出品者</span>}
                </TableCell>
                <TableCell>{DOCUMENT_LABELS[r.document_type] ?? r.document_type}</TableCell>
                <TableCell>
                  <Pill value={identityStatus(r.status)} />
                </TableCell>
                <TableCell className="text-muted-foreground">{r.reviewed_at ? `${dateTimeJa(r.reviewed_at)}${r.reviewer ? `（${r.reviewer}）` : ""}` : "-"}</TableCell>
                <TableCell className="pr-5">
                  <Button asChild size="sm" variant={r.status === "submitted" ? "default" : "outline"}>
                    <Link href={`/admin/identity/${r.id}`}>{r.status === "submitted" ? "確認する" : "詳細"}</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
      {rows.length >= 200 && <p className="mt-2 text-xs text-muted-foreground">200件まで表示しています。</p>}
    </>
  );
}
