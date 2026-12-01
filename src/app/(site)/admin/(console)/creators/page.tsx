import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, ImageIcon } from "lucide-react";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, DemoTag, EmptyRow, FilterLinks, Pill, buildHref, enumParam, type SearchParams } from "@/components/admin/ui";
import { CREATOR_STATUS_KEYS, creatorStatus, profileReviewStatus, verificationStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listCreatorsAdmin, listVerificationQueue } from "@/server/services/admin";
import { getServiceStatus } from "@/server/env";
import { dateTimeJa, perMinute } from "@/lib/format";
import { listInvitations } from "@/server/services/verification";
import { InviteForm, ReviewButtons, RevokeInvitationButton } from "./creator-actions";

export const metadata: Metadata = { title: "出品者審査" };

const VIEWS = ["queue", "all", "invite"] as const;

export default async function AdminCreatorsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageStaff("/admin/creators");
  const isAdmin = user.roles.includes("admin");
  const sp = await searchParams;
  let view = enumParam(sp.view, VIEWS) ?? "queue";
  if (view === "invite" && !isAdmin) view = "queue";

  const tabs = [
    { label: "審査キュー", href: "/admin/creators", active: view === "queue" },
    { label: "出品者一覧", href: "/admin/creators?view=all", active: view === "all" },
    ...(isAdmin ? [{ label: "招待", href: "/admin/creators?view=invite", active: view === "invite" }] : []),
  ];

  return (
    <>
      <PageTitle title="出品者審査" description="プロフィール審査・出品者の状態確認・招待リンクの発行を行います。" />
      <FilterLinks items={tabs} label="表示切り替え" />
      {view === "queue" && <QueueView />}
      {view === "all" && <AllView status={enumParam(sp.status, CREATOR_STATUS_KEYS)} />}
      {view === "invite" && <InviteView />}
    </>
  );
}

async function QueueView() {
  const rows = await listVerificationQueue();
  const pending = rows.filter((r) => r.creator_status === "pending_review");
  const others = rows.filter((r) => r.creator_status !== "pending_review");
  return (
    <div className="grid gap-6">
      <AdminCard title={`審査待ち（${pending.length}件）`} description="プロフィール内容をプレビューで確認してから承認・否認してください。" flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">出品者</TableHead>
              <TableHead>本人確認</TableHead>
              <TableHead>年齢確認</TableHead>
              <TableHead className="text-right">画像</TableHead>
              <TableHead>登録日時</TableHead>
              <TableHead className="pr-5">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pending.length === 0 && <EmptyRow colSpan={6}>審査待ちのプロフィールはありません</EmptyRow>}
            {pending.map((r) => (
              <TableRow key={r.creator_id}>
                <TableCell className="pl-5">
                  <PreviewLink slug={r.slug} name={r.display_name} />
                </TableCell>
                <TableCell>
                  <Pill value={verificationStatus(r.identity_status)} />
                </TableCell>
                <TableCell>{r.age_verified ? "確認済み" : <span className="text-warning">未確認</span>}</TableCell>
                <TableCell className="text-right tabular">
                  <span className="inline-flex items-center gap-1">
                    <ImageIcon className="size-3.5 text-muted-foreground" aria-hidden />
                    {r.images}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground">{dateTimeJa(r.created_at)}</TableCell>
                <TableCell className="pr-5">
                  <ReviewButtons creatorId={r.creator_id} displayName={r.display_name} identityVerified={r.verification === "verified"} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>

      <AdminCard title="その他の出品者" description="審査済み・下書きなど（最近更新された順）" flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">出品者</TableHead>
              <TableHead>状態</TableHead>
              <TableHead>プロフィール審査</TableHead>
              <TableHead>本人確認</TableHead>
              <TableHead className="pr-5">登録日時</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {others.length === 0 && <EmptyRow colSpan={5} />}
            {others.map((r) => (
              <TableRow key={r.creator_id}>
                <TableCell className="pl-5">
                  <PreviewLink slug={r.slug} name={r.display_name} />
                </TableCell>
                <TableCell>
                  <Pill value={creatorStatus(r.creator_status)} />
                </TableCell>
                <TableCell>
                  <Pill value={profileReviewStatus(r.profile_review_status)} />
                </TableCell>
                <TableCell>
                  <Pill value={verificationStatus(r.verification)} />
                </TableCell>
                <TableCell className="pr-5 text-muted-foreground">{dateTimeJa(r.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
    </div>
  );
}

async function AllView({ status }: { status: string | undefined }) {
  const rows = await listCreatorsAdmin(status);
  const chips = [
    { label: "すべて", href: "/admin/creators?view=all", active: !status },
    ...CREATOR_STATUS_KEYS.map((s) => ({ label: creatorStatus(s).label, href: buildHref("/admin/creators", { view: "all", status: s }), active: status === s })),
  ];
  return (
    <>
      <FilterLinks items={chips} label="状態で絞り込み" />
      <AdminCard flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">出品者</TableHead>
              <TableHead>メールアドレス</TableHead>
              <TableHead>状態</TableHead>
              <TableHead>本人確認</TableHead>
              <TableHead className="text-right">料金</TableHead>
              <TableHead className="text-right">通話数</TableHead>
              <TableHead className="text-right">評価</TableHead>
              <TableHead className="pr-5">登録日時</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={8} />}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-5">
                  <PreviewLink slug={r.slug} name={r.display_name} />
                  <DemoTag show={r.is_demo} />
                </TableCell>
                <TableCell>
                  <Link href={`/admin/users/${r.user_id}`} className="text-primary hover:underline">
                    {r.email ?? "-"}
                  </Link>
                </TableCell>
                <TableCell>
                  <Pill value={creatorStatus(r.status)} />
                </TableCell>
                <TableCell>
                  <Pill value={verificationStatus(r.verification)} />
                </TableCell>
                <TableCell className="text-right tabular">{perMinute(r.price_per_minute)}</TableCell>
                <TableCell className="text-right tabular">{Number(r.call_count).toLocaleString("ja-JP")}</TableCell>
                <TableCell className="text-right tabular">{Number(r.rating_avg).toFixed(2)}</TableCell>
                <TableCell className="pr-5 text-muted-foreground">{dateTimeJa(r.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminCard>
      {rows.length >= 200 && <p className="mt-2 text-xs text-muted-foreground">最新の200件を表示しています。</p>}
    </>
  );
}

async function InviteView() {
  const status = getServiceStatus();
  const rows = await listInvitations();
  const now = requestTime();
  const state = (r: (typeof rows)[number]) =>
    r.accepted_at
      ? { label: "登録済み", tone: "success" as const }
      : r.revoked_at
        ? { label: "取り消し済み", tone: "default" as const }
        : r.expires_at.getTime() < now
          ? { label: "期限切れ", tone: "default" as const }
          : { label: "招待中", tone: "info" as const };
  return (
    <div className="grid gap-6">
      <AdminCard
        title="出品者を招待"
        description="招待リンクから登録すると、一般募集を停止している場合でも出品者として登録できます。招待されたメールアドレスでのログインが必要です。"
      >
        <InviteForm emailReady={status.email === "ok" || status.email === "demo"} />
      </AdminCard>
      <AdminCard title="招待の一覧" flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">招待日時</TableHead>
              <TableHead>メールアドレス</TableHead>
              <TableHead>状態</TableHead>
              <TableHead>有効期限</TableHead>
              <TableHead>登録した会員</TableHead>
              <TableHead className="pr-5">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={6}>招待はまだありません</EmptyRow>}
            {rows.map((r) => {
              const s = state(r);
              return (
                <TableRow key={r.id}>
                  <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(r.created_at)}</TableCell>
                  <TableCell>{r.email}</TableCell>
                  <TableCell>
                    <Pill value={s} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{dateTimeJa(r.expires_at)}</TableCell>
                  <TableCell>{r.accepted_nickname ?? "-"}</TableCell>
                  <TableCell className="pr-5">{s.label === "招待中" ? <RevokeInvitationButton id={r.id} email={r.email} /> : <span className="text-xs text-muted-foreground">-</span>}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </AdminCard>
    </div>
  );
}

/** Wall-clock time of this (dynamic, per-request) render. */
function requestTime(): number {
  return Date.now();
}

function PreviewLink({ slug, name }: { slug: string; name: string }) {
  return (
    <Link href={`/creators/${slug}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
      {name}
      <ExternalLink className="size-3" aria-label="（新しいタブでプレビュー）" />
    </Link>
  );
}
