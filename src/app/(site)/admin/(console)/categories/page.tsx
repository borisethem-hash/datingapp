import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle, StatusPill } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow } from "@/components/admin/ui";
import { requirePageStaff } from "@/server/auth/session";
import { listAllCategories } from "@/server/services/admin";
import { categoryIcon } from "@/lib/categories";
import { CategoryDialog } from "./category-dialog";

export const metadata: Metadata = { title: "カテゴリー管理" };

export default async function AdminCategoriesPage() {
  await requirePageStaff("/admin/categories", { adminOnly: true });
  const rows = await listAllCategories();
  const nextSort = rows.reduce((m, r) => Math.max(m, r.sort_order), 0) + 10;

  return (
    <>
      <PageTitle title="カテゴリー" description="出品者が選択できる話題のカテゴリーです。非公開にすると一覧や検索に表示されなくなります。" actions={<CategoryDialog nextSortOrder={nextSort} />} />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">表示順</TableHead>
              <TableHead>カテゴリー</TableHead>
              <TableHead>スラッグ</TableHead>
              <TableHead>説明</TableHead>
              <TableHead className="text-right">出品者数</TableHead>
              <TableHead>状態</TableHead>
              <TableHead className="pr-5">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={7}>カテゴリーがありません</EmptyRow>}
            {rows.map((c) => {
              const Icon = categoryIcon(c.icon);
              return (
                <TableRow key={c.id}>
                  <TableCell className="pl-5 tabular">{c.sort_order}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-2 font-medium">
                      <span className="grid size-7 place-items-center rounded-lg bg-brand-soft text-primary">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      {c.name}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Link href={`/categories/${c.slug}`} target="_blank" rel="noopener" className="font-mono text-xs text-primary hover:underline">
                      {c.slug}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-80 min-w-40 truncate text-muted-foreground" title={c.description ?? undefined}>
                    {c.description ?? "-"}
                  </TableCell>
                  <TableCell className="text-right tabular">{c.creators}</TableCell>
                  <TableCell>{c.is_active ? <StatusPill tone="success">公開</StatusPill> : <StatusPill>非公開</StatusPill>}</TableCell>
                  <TableCell className="pr-5">
                    <CategoryDialog category={c} />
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
