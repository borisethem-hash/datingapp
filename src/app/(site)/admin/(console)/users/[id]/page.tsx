import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, DemoTag, EmptyRow, KeyValues, Pill } from "@/components/admin/ui";
import { ROLE_LABELS, accountStatus, creatorStatus, identityStatus, reportStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { getUserDetail } from "@/server/services/admin";
import { MODERATION_LABELS, REPORT_CATEGORIES, type ModerationAction } from "@/server/services/reports";
import { dateTimeJa, yen } from "@/lib/format";
import { RevokeIdentityButton } from "../../identity/identity-review";
import { ModerationForm, RoleControls } from "../user-actions";

export const metadata: Metadata = { title: "ユーザー詳細" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requirePageStaff(`/admin/users/${encodeURIComponent(id)}`);
  if (!UUID.test(id)) notFound();
  const user = await getUserDetail(id);
  if (!user) notFound();

  const isAdmin = viewer.roles.includes("admin");
  const isSelf = viewer.id === user.id;
  const allowed: ModerationAction[] = ["warning"];
  if (user.status === "active") allowed.push("suspend", "ban");
  if (user.status === "suspended") allowed.push("ban");
  if (user.status === "suspended" || user.status === "banned") allowed.push("restore");
  if (user.creator?.status === "approved") allowed.push("hide_profile");
  if (user.creator?.status === "hidden") allowed.push("unhide_profile");
  const categoryLabel = REPORT_CATEGORIES as Record<string, string>;

  return (
    <>
      <PageTitle title={user.nickname} description={`ユーザーID: ${user.id}`} back="/admin/users" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid min-w-0 gap-6">
          <AdminCard title="基本情報">
            <KeyValues
              items={[
                { label: "メールアドレス", value: user.email ?? "-" },
                {
                  label: "状態",
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <Pill value={accountStatus(user.status)} />
                      {user.suspended_until && <span className="text-xs text-muted-foreground">{dateTimeJa(user.suspended_until)} まで</span>}
                    </span>
                  ),
                },
                {
                  label: "権限",
                  value: user.roles.length ? user.roles.map((r) => ROLE_LABELS[r] ?? r).join("・") : "会員",
                },
                { label: "登録日時", value: dateTimeJa(user.created_at) },
                { label: "無断キャンセル回数", value: `${user.no_show_count}回` },
                { label: "直前キャンセル回数", value: `${user.late_cancel_count}回` },
                {
                  label: "出品者プロフィール",
                  value: user.creator ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <Link href={`/creators/${user.creator.slug}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-primary hover:underline">
                        /{user.creator.slug}
                        <ExternalLink className="size-3" aria-hidden />
                      </Link>
                      <Pill value={creatorStatus(user.creator.status)} />
                    </span>
                  ) : (
                    "なし"
                  ),
                },
                {
                  label: "本人確認",
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {user.identity?.verified_at ? (
                        <>
                          <Pill value={{ label: "本人確認済み", tone: "success" }} />
                          <span className="text-xs text-muted-foreground">{dateTimeJa(user.identity.verified_at)}</span>
                        </>
                      ) : (
                        <Pill value={user.identity?.last_status ? identityStatus(user.identity.last_status) : { label: "未提出", tone: "default" }} />
                      )}
                      {user.identity?.last_id && (
                        <Link href={`/admin/identity/${user.identity.last_id}`} className="text-xs text-primary hover:underline">
                          申請を見る
                        </Link>
                      )}
                    </span>
                  ),
                },
                { label: "通話回数（購入者として）", value: `${user.totals.calls.toLocaleString("ja-JP")}回` },
                ...(isAdmin ? [{ label: "お支払いの合計", value: yen(user.totals.spent) }] : []),
                { label: "ブロックされている数", value: `${user.totals.blocked_by.toLocaleString("ja-JP")}人` },
                { label: "このユーザーによる通報", value: `${user.totals.reports_made.toLocaleString("ja-JP")}件` },
                { label: "データ種別", value: user.is_demo ? <DemoTag show /> : "通常" },
              ]}
            />
          </AdminCard>

          <AdminCard title="措置の履歴" description="直近20件" flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">日時</TableHead>
                  <TableHead>措置</TableHead>
                  <TableHead>理由</TableHead>
                  <TableHead className="pr-5">期限</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {user.actions.length === 0 && <EmptyRow colSpan={4}>措置の履歴はありません</EmptyRow>}
                {user.actions.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(a.created_at)}</TableCell>
                    <TableCell className="font-medium">{MODERATION_LABELS[a.action as ModerationAction] ?? a.action}</TableCell>
                    <TableCell className="max-w-96 min-w-48 whitespace-normal">{a.reason}</TableCell>
                    <TableCell className="pr-5 text-muted-foreground">{a.expires_at ? dateTimeJa(a.expires_at) : "-"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </AdminCard>

          <AdminCard
            title="このユーザーへの通報"
            description="直近20件"
            action={
              <Link href="/admin/reports" className="text-sm text-primary hover:underline">
                通報一覧へ
              </Link>
            }
            flush
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">日時</TableHead>
                  <TableHead>カテゴリー</TableHead>
                  <TableHead className="pr-5">状態</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {user.reports.length === 0 && <EmptyRow colSpan={3}>通報はありません</EmptyRow>}
                {user.reports.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(r.created_at)}</TableCell>
                    <TableCell>{categoryLabel[r.category] ?? r.category}</TableCell>
                    <TableCell className="pr-5">
                      <Pill value={reportStatus(r.status)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </AdminCard>
        </div>

        <div className="grid content-start gap-6">
          <AdminCard title="措置を行う" description={isSelf ? "自分自身には措置を行えません。" : "内容は対象ユーザーに通知され、監査ログに記録されます。"}>
            {isSelf || user.status === "deleted" ? (
              <p className="text-sm text-muted-foreground">{user.status === "deleted" ? "退会済みのユーザーには措置を行えません。" : "別の管理者に依頼してください。"}</p>
            ) : (
              <ModerationForm userId={user.id} labels={MODERATION_LABELS} allowed={allowed} />
            )}
          </AdminCard>

          {user.identity?.verified_at && user.status !== "deleted" && !isSelf && (
            <AdminCard title="本人確認" description="なりすましなどが判明した場合に、本人確認を取り消して再提出を求めます。">
              <RevokeIdentityButton userId={user.id} nickname={user.nickname} />
            </AdminCard>
          )}

          {isAdmin && (
            <AdminCard title="管理権限" description="モデレーター・管理者の権限を付与または削除します。">
              <RoleControls userId={user.id} roles={user.roles} isSelf={isSelf} />
            </AdminCard>
          )}
        </div>
      </div>
    </>
  );
}
