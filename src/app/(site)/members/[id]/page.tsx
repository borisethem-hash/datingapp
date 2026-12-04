import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, CalendarDays } from "lucide-react";
import { PageContainer, PageTitle, StatCard } from "@/components/common/page";
import { UserAvatar } from "@/components/common/user-avatar";
import { MemberSafetyBar } from "@/components/safety/safety-actions";
import { requirePageUser } from "@/server/auth/session";
import { getMemberProfile } from "@/server/services/members";
import { dateJa, durationJa, relativeJa } from "@/lib/format";

export const metadata: Metadata = { title: "会員プロフィール", robots: { index: false, follow: false } };

/** Profile of a member as seen by the creators they have called or booked (and by the member themselves). */
export default async function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requirePageUser(`/members/${id}`);
  const m = await getMemberProfile(user, id);
  if (!m) notFound();

  return (
    <PageContainer narrow>
      <PageTitle title="会員プロフィール" back={user.creatorId && !m.isSelf ? "/creator/calls" : "/mypage"} />
      <section className="bg-blush rounded-3xl border border-border/80 p-5 shadow-card md:p-6">
        <div className="flex items-center gap-4">
          <span className="ring-gradient block shrink-0 rounded-full p-0.5">
            <UserAvatar name={m.nickname} src={m.avatarUrl} className="size-20 text-2xl" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl md:text-2xl">{m.nickname} さん</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {m.identityVerified && (
                <span className="inline-flex items-center gap-0.5 font-bold text-primary">
                  <BadgeCheck className="size-4" aria-hidden />
                  本人確認済み
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-3.5" aria-hidden />
                {dateJa(m.memberSince)} 登録
              </span>
            </div>
          </div>
        </div>
        <p className="mt-4 text-sm whitespace-pre-wrap">{m.bio || <span className="text-muted-foreground">自己紹介はまだありません。</span>}</p>
      </section>

      {m.isSelf ? (
        <p className="mt-4 rounded-2xl bg-secondary p-4 text-sm text-muted-foreground">
          通話・予約をした出品者には、このように表示されます。メールアドレスや生年月日は表示されません。
          <Link href="/mypage/settings" className="ml-1 font-bold text-primary">
            プロフィールを編集する
          </Link>
        </p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="あなたとの通話" value={`${m.callCount.toLocaleString("ja-JP")}回`} className="rounded-2xl border-border/80 shadow-card" />
            <StatCard label="合計の通話時間" value={durationJa(m.callSeconds)} className="rounded-2xl border-border/80 shadow-card" />
            <StatCard label="最後の通話" value={m.lastCallAt ? relativeJa(m.lastCallAt) : "—"} className="rounded-2xl border-border/80 shadow-card" />
          </div>
          <MemberSafetyBar userId={m.id} name={m.nickname} blocked={m.blockedByViewer} className="mt-4" />
        </>
      )}
    </PageContainer>
  );
}
