import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, JsonPreview, pageParam, type SearchParams } from "@/components/admin/ui";
import { AUDIT_ACTION_LABELS } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listAuditLogs } from "@/server/services/admin";
import { dateTimeJa } from "@/lib/format";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const metadata: Metadata = { title: "監査ログ" };

const PER_PAGE = 100;

export default async function AdminAuditPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/audit", { adminOnly: true });
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const rows = await listAuditLogs(page);
  const btn = "inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-white px-3 text-sm hover:bg-secondary";

  return (
    <>
      <PageTitle title="監査ログ" description="管理操作の記録です（新しい順）。記録は変更・削除できません。" />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">日時</TableHead>
              <TableHead>操作者</TableHead>
              <TableHead>操作</TableHead>
              <TableHead>対象</TableHead>
              <TableHead className="pr-5">詳細</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={5}>記録はありません</EmptyRow>}
            {rows.map((l) => (
              <TableRow key={l.id} className="align-top">
                <TableCell className="pl-5 align-top text-muted-foreground">{dateTimeJa(l.created_at)}</TableCell>
                <TableCell className="align-top">{l.actor ?? <span className="text-muted-foreground">システム</span>}</TableCell>
                <TableCell className="align-top">
                  <span className="font-medium">{AUDIT_ACTION_LABELS[l.action] ?? l.action}</span>
                  <span className="block font-mono text-[11px] text-muted-foreground">{l.action}</span>
                </TableCell>
                <TableCell className="align-top">
                  {l.target_type === "user" && l.target_id ? (
                    <Link href={`/admin/users/${l.target_id}`} className="font-mono text-xs text-primary hover:underline">
                      user:{l.target_id.slice(0, 8)}
                    </Link>
                  ) : l.target_type ? (
                    <span className="font-mono text-xs" title={l.target_id ?? undefined}>
                      {l.target_type}:{(l.target_id ?? "").slice(0, 24)}
                    </span>
                  ) : (
                    "-"
                  )}
                </TableCell>
                <TableCell className="pr-5 align-top whitespace-normal">
                  <JsonPreview value={l.details} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
      <nav aria-label="ページ送り" className="mt-4 flex items-center justify-between text-sm">
        {page > 1 ? (
          <Link href={page === 2 ? "/admin/audit" : `/admin/audit?page=${page - 1}`} className={btn}>
            <ChevronLeft className="size-4" aria-hidden />
            新しい記録
          </Link>
        ) : (
          <span />
        )}
        <span className="text-muted-foreground">{page} ページ目</span>
        {rows.length === PER_PAGE ? (
          <Link href={`/admin/audit?page=${page + 1}`} className={btn}>
            古い記録
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </>
  );
}
