import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { PageTitle } from "@/components/common/page";
import { AdminCard, KeyValues, Pill } from "@/components/admin/ui";
import { accountStatus, identityStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { getIdentityDetail, type IdentitySide } from "@/server/services/identity";
import { DOCUMENT_LABELS } from "@/domain/identity";
import { dateTimeJa } from "@/lib/format";
import { IdentityReviewForm } from "../identity-review";

export const metadata: Metadata = { title: "本人確認の審査", robots: { index: false, follow: false } };

const SIDE: Record<IdentitySide, string> = { front: "表面", back: "裏面", selfie: "本人の顔写真" };

function age(dob: string): number {
  const now = new Date();
  const [y, m, d] = dob.split("-").map(Number) as [number, number, number];
  const jst = new Date(now.getTime() + 9 * 3600_000);
  const before = jst.getUTCMonth() + 1 < m || (jst.getUTCMonth() + 1 === m && jst.getUTCDate() < d);
  return jst.getUTCFullYear() - y - (before ? 1 : 0);
}

export default async function AdminIdentityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requirePageStaff(`/admin/identity/${encodeURIComponent(id)}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const v = await getIdentityDetail(id);
  if (!v) notFound();
  const isSelf = v.user_id === viewer.id;
  const dobDiffers = v.date_of_birth && v.registered_dob && v.date_of_birth !== v.registered_dob;

  return (
    <>
      <PageTitle title={`${v.nickname} さんの本人確認`} description={`申請ID: ${v.id}`} back="/admin/identity" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid min-w-0 content-start gap-6">
          {v.duplicates.length > 0 && (
            <div role="alert" className="rounded-2xl border border-destructive/30 bg-danger-soft p-4 text-sm">
              <p className="flex items-center gap-2 font-bold text-destructive">
                <TriangleAlert className="size-5 shrink-0" aria-hidden />
                同じ氏名・生年月日の別アカウントがあります
              </p>
              <ul className="mt-2 grid gap-1">
                {v.duplicates.map((d) => (
                  <li key={d.user_id} className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/users/${d.user_id}`} className="text-primary hover:underline">
                      {d.nickname}
                    </Link>
                    <Pill value={accountStatus(d.status)} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <AdminCard title="提出された画像" description="画像の表示は監査ログに記録されます。">
            {v.sides.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {v.images_purged_at ? `画像は${dateTimeJa(v.images_purged_at)}に削除されました。` : "画像はありません。"}
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {v.sides.map((s) => (
                  <figure key={s} className="grid gap-1.5">
                    <figcaption className="text-sm font-bold">{SIDE[s]}</figcaption>
                    <a href={`/api/admin/identity/${v.id}/${s}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border bg-secondary">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, uncached document image */}
                      <img src={`/api/admin/identity/${v.id}/${s}`} alt={`${SIDE[s]}（クリックで拡大）`} className="max-h-96 w-full object-contain" />
                    </a>
                  </figure>
                ))}
              </div>
            )}
          </AdminCard>

          <AdminCard title="申請内容">
            <KeyValues
              items={[
                { label: "状態", value: <Pill value={identityStatus(v.status)} /> },
                { label: "書類", value: DOCUMENT_LABELS[v.document_type] ?? v.document_type },
                { label: "氏名（申請）", value: v.legal_name ?? "-" },
                {
                  label: "生年月日（申請）",
                  value: v.date_of_birth ? (
                    <>
                      {v.date_of_birth}（{age(v.date_of_birth)}歳）
                      {dobDiffers && <span className="ml-2 text-xs font-bold text-destructive">登録時の申告（{v.registered_dob}）と異なります</span>}
                    </>
                  ) : (
                    "-"
                  ),
                },
                {
                  label: "会員",
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <Link href={`/admin/users/${v.user_id}`} className="text-primary hover:underline">
                        {v.nickname}
                      </Link>
                      <Pill value={accountStatus(v.account_status)} />
                    </span>
                  ),
                },
                { label: "メールアドレス", value: v.email ?? "-" },
                {
                  label: "出品者ページ",
                  value: v.creator_slug ? (
                    <Link href={`/creators/${v.creator_slug}`} target="_blank" rel="noopener" className="text-primary hover:underline">
                      {v.display_name}
                    </Link>
                  ) : (
                    "なし"
                  ),
                },
                { label: "提出日時", value: dateTimeJa(v.created_at) },
                { label: "審査日時", value: v.reviewed_at ? `${dateTimeJa(v.reviewed_at)}${v.reviewer ? `（${v.reviewer}）` : ""}` : "-" },
                ...(v.rejection_reason ? [{ label: "否認理由", value: v.rejection_reason }] : []),
              ]}
            />
          </AdminCard>

          {v.history.length > 0 && (
            <AdminCard title="過去の申請">
              <ul className="grid gap-2 text-sm">
                {v.history.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center gap-2">
                    <Pill value={identityStatus(h.status)} />
                    <Link href={`/admin/identity/${h.id}`} className="text-primary hover:underline">
                      {dateTimeJa(h.created_at)}・{DOCUMENT_LABELS[h.document_type] ?? h.document_type}
                    </Link>
                    {h.rejection_reason && <span className="text-muted-foreground">{h.rejection_reason}</span>}
                  </li>
                ))}
              </ul>
            </AdminCard>
          )}
        </div>

        <AdminCard title="審査" className="h-fit xl:sticky xl:top-20" description="書類と申請内容、顔写真が一致していることを確認してください。">
          {v.status !== "submitted" ? (
            <p className="text-sm text-muted-foreground">この申請は処理済みです。</p>
          ) : isSelf ? (
            <p className="text-sm text-muted-foreground">自分自身の申請は審査できません。別の担当者に依頼してください。</p>
          ) : (
            <IdentityReviewForm id={v.id} nickname={v.nickname} dateOfBirth={v.date_of_birth ?? ""} />
          )}
        </AdminCard>
      </div>
    </>
  );
}
