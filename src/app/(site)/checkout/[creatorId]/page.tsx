import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { CheckoutClient } from "@/components/checkout/checkout-client";
import { requirePageUser } from "@/server/auth/session";
import { getCheckoutInfo } from "@/server/services/checkout";
import { shortDateTimeJa } from "@/lib/format";
import { BadgeCheck, PhoneOff } from "lucide-react";

export const metadata: Metadata = { title: "通話の申し込み", robots: { index: false } };

type Props = { params: Promise<{ creatorId: string }>; searchParams: Promise<{ reservation?: string; session?: string }> };

export default async function CheckoutPage({ params, searchParams }: Props) {
  const [{ creatorId }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(creatorId)) notFound();
  const user = await requirePageUser(`/checkout/${creatorId}${sp.reservation ? `?reservation=${sp.reservation}` : ""}`);
  const reservationId = sp.reservation && /^[0-9a-f-]{36}$/.test(sp.reservation) ? sp.reservation : null;
  const info = await getCheckoutInfo(creatorId, user.id, reservationId);
  if (!info) notFound();

  let blocker: string | null = null;
  let identity = false;
  if (info.isSelf) blocker = "ご自身には通話を申し込めません。";
  else if (!info.isPublic) blocker = "この出品者は現在通話を受け付けていません。";
  else if (info.blocked) blocker = "この出品者には通話を申し込めません。";
  else if (info.missingService) blocker = `${info.missingService}が未設定のため、現在は通話できません。`;
  else if (!info.accountReady) blocker = "この出品者は現在通話を受け付けていません。";
  else if (!info.paymentsEnabled) blocker = "現在、決済の受付を一時停止しています。";
  else if (user.status !== "active") blocker = "アカウントが利用停止中のため、通話を申し込めません。";
  else if (info.identityRequired && !user.identityVerified) identity = true;
  else if (reservationId && !info.reservation) blocker = "予約が見つかりません。";
  else if (info.reservation?.joinState === "not_yet") blocker = `予約時間（${shortDateTimeJa(info.reservation.startAt)}）の少し前から通話を開始できます。`;
  else if (info.reservation?.joinState === "closed") blocker = "この予約の通話可能時間は終了しました。";
  else if (!info.reservation && info.presence !== "online" && !sp.session) {
    blocker = info.presence === "busy" ? "現在ほかの方と通話中です。しばらくしてからお試しください。" : "現在この出品者は受付を停止しています。予約をご利用ください。";
  } else if (info.options.length === 0) blocker = "まもなく予約が入っているため、現在は通話できません。";

  return (
    <PageContainer narrow className="pb-10">
      <h1 className="mb-4 text-xl font-bold">{info.reservation ? "予約の通話を開始" : "通話の申し込み"}</h1>
      {identity ? (
        <EmptyState
          icon={BadgeCheck}
          title="通話のご利用には本人確認が必要です"
          description="本人確認書類を提出し、確認が完了すると通話・予約をご利用いただけます。"
          action={
            <Button asChild>
              <Link href="/mypage/verification">本人確認へ進む</Link>
            </Button>
          }
        />
      ) : blocker ? (
        <EmptyState
          icon={PhoneOff}
          title={blocker}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline">
                <Link href={`/creators/${info.creator.slug}`}>プロフィールに戻る</Link>
              </Button>
              {!info.reservation && (
                <Button asChild>
                  <Link href={`/booking/${info.creator.id}`}>予約する</Link>
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <CheckoutClient
          creator={info.creator}
          price={info.price}
          options={info.options}
          reservationId={info.reservation?.id ?? null}
          ringTimeoutSeconds={info.ringTimeoutSeconds}
          limitWarningSeconds={info.limitWarningSeconds}
          resumeSessionId={sp.session && /^[0-9a-f-]{36}$/.test(sp.session) ? sp.session : null}
        />
      )}
    </PageContainer>
  );
}
