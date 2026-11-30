import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { PageTitle } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, DemoTag, EmptyRow, Pagination, Pill, pageParam, strParam, type SearchParams } from "@/components/admin/ui";
import { ROLE_LABELS, accountStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listUsers } from "@/server/services/admin";
import { dateTimeJa } from "@/lib/format";

export const metadata: Metadata = { title: "ユーザー管理" };

export default async function AdminUsersPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/users");
  const sp = await searchParams;
  const q = strParam(sp.q)?.trim() ?? "";
  const page = pageParam(sp.page);
  const rows = await listUsers(q, page);
  const total = rows[0]?.total ?? 0;

  return (
    <>
      <PageTitle title="ユーザー" description="メールアドレス・ニックネーム・ユーザーIDで検索できます。" />
      <form method="get" action="/admin/users" className="mb-4 flex gap-2" role="search">
        <label htmlFor="user-q" className="sr-only">
          検索キーワード
        </label>
        <Input id="user-q" name="q" defaultValue={q} placeholder="例: taro@example.com / たろう" className="max-w-md" maxLength={200} />
        <Button type="submit" variant="outline">
          <Search aria-hidden />
          検索
        </Button>
      </form>
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">ニックネーム</TableHead>
              <TableHead>メールアドレス</TableHead>
              <TableHead>権限</TableHead>
              <TableHead>状態</TableHead>
              <TableHead className="text-right">無断キャンセル</TableHead>
              <TableHead className="pr-5">登録日時</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={6}>{q ? "該当するユーザーが見つかりません" : "ユーザーがいません"}</EmptyRow>}
            {rows.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="pl-5">
                  <Link href={`/admin/users/${u.id}`} className="font-medium text-primary hover:underline">
                    {u.nickname}
                  </Link>
                  <DemoTag show={u.is_demo} />
                </TableCell>
                <TableCell className="max-w-64 truncate">{u.email ?? "-"}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {u.roles
                      .filter((r) => r !== "customer")
                      .map((r) => (
                        <span key={r} className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-primary">
                          {ROLE_LABELS[r] ?? r}
                        </span>
                      ))}
                    {u.roles.every((r) => r === "customer") && <span className="text-xs text-muted-foreground">会員</span>}
                  </div>
                </TableCell>
                <TableCell>
                  <Pill value={accountStatus(u.status)} />
                </TableCell>
                <TableCell className="text-right tabular">{u.no_show_count}</TableCell>
                <TableCell className="pr-5 text-muted-foreground">{dateTimeJa(u.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
      <Pagination base="/admin/users" params={{ q }} page={page} total={total} perPage={50} />
    </>
  );
}
