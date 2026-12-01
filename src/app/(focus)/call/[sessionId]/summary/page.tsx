import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, Clock, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/common/user-avatar";
import { StatusPill } from "@/components/common/page";
import { ReviewForm } from "@/components/call/review-form";
import { SummarySafety } from "@/components/call/summary-safety";
import { requirePageUser } from "@/server/auth/session";
import { getCallView } from "@/server/services/calls";
import { isAppError } from "@/server/errors";
import { durationJa, perMinute, yen } from "@/lib/format";

export const metadata: Metadata = { title: "通話の結果", robots: { index: false } };

const REASON: Record<string, string> = {
  customer_ended: "購入者が終了しました",
  creator_ended: "出品者が終了しました",
  limit_reached: "最大通話時間に達したため自動終了しました",
  disconnected: "接続が切れたため終了しました",
  admin_terminated: "運営により終了しました",
  blocked: "ブロックにより終了しました",
  emergency: "緊急終了しました",
  rejected: "出品者が応答できませんでした",
  missed: "出品者が応答しませんでした",
  cancelled: "キャンセルされました",
  payment_failed: "支払い承認が完了しませんでした",
  connect_timeout: "接続できなかったため終了しました",
  system: "システムの都合により終了しました",
};

const PAYMENT: Record<string, { label: string; tone: "success" | "warning" | "danger" | "default" }> = {
  captured: { label: "決済完了", tone: "success" },
  partially_refunded: { label: "一部返金済み", tone: "warning" },
  refunded: { label: "返金済み", tone: "warning" },
  canceled: { label: "請求なし（承認解放済み）", tone: "default" },
  capture_failed: { label: "決済確認中", tone: "warning" },
  authorized: { label: "決済処理中", tone: "warning" },
  failed: { label: "決済失敗", tone: "danger" },
};

export default async function SummaryPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ report?: string }> }) {
  const [{ sessionId }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) notFound();
  const user = await requirePageUser(`/call/${sessionId}/summary`);
  let v;
  try {
    v = await getCallView(user, sessionId);
  } catch (e) {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  }
  const isCustomer = v.role === "customer";
  const charged = (v.finalAmount ?? 0) > 0;
  const pay = PAYMENT[v.payment.status] ?? { label: v.payment.status, tone: "default" as const };
  const canReview = isCustomer && v.status === "completed" && ["captured", "partially_refunded"].includes(v.payment.status) && !v.hasReview;

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <div className="text-center">
        <CircleCheck className="mx-auto size-10 text-primary" aria-hidden />
        <h1 className="mt-2 text-xl font-bold">{charged ? "通話が終了しました" : "通話は成立しませんでした"}</h1>
        {v.endReason && <p className="mt-1 text-sm text-muted-foreground">{REASON[v.endReason] ?? ""}</p>}
      </div>

      <section className="mt-6 rounded-lg border bg-white p-4">
        <div className="flex items-center gap-3">
          <UserAvatar name={v.peer.nickname} src={v.peer.avatarUrl} className="size-12" />
          <div>
            {isCustomer ? (
              <p className="font-bold">{v.peer.nickname} さん</p>
            ) : (
              <Link href={`/members/${v.customerId}`} className="font-bold text-primary hover:underline">
                {v.peer.nickname} さん
              </Link>
            )}
            <p className="text-xs text-muted-foreground">{perMinute(v.pricePerMinute)}</p>
          </div>
          <span className="ml-auto">
            <StatusPill tone={pay.tone}>{pay.label}</StatusPill>
          </span>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="flex items-center gap-1 text-muted-foreground">
            <Clock className="size-3.5" aria-hidden />
            通話時間
          </dt>
          <dd className="text-right tabular">{durationJa(v.connectedSeconds)}</dd>
          <dt className="text-muted-foreground">課金対象</dt>
          <dd className="text-right tabular">{v.billedMinutes ?? 0}分</dd>
          <dt className="font-bold">{isCustomer ? "お支払い金額（税込）" : "売上"}</dt>
          <dd className="text-right text-lg font-bold text-primary tabular">{yen(v.finalAmount ?? 0)}</dd>
          {!isCustomer && v.creatorEarning !== null && (
            <>
              <dt className="text-muted-foreground">あなたの報酬</dt>
              <dd className="text-right font-bold tabular">{yen(v.creatorEarning)}</dd>
            </>
          )}
          {isCustomer && (
            <>
              <dt className="text-muted-foreground">支払承認額</dt>
              <dd className="text-right tabular text-muted-foreground">{yen(v.authorizedAmount)}（未使用分は解放）</dd>
            </>
          )}
        </dl>
        {v.isDemo && <p className="mt-3 rounded bg-highlight-soft p-2 text-xs">デモ通話のため、実際の請求・送金は発生していません。</p>}
        {isCustomer && v.payment.receiptNumber && (
          <Button asChild variant="outline" size="sm" className="mt-4 w-full">
            <Link href="/mypage/payments">
              <Receipt aria-hidden />
              領収情報を見る（{v.payment.receiptNumber}）
            </Link>
          </Button>
        )}
      </section>

      {canReview && (
        <section className="mt-6 rounded-lg border bg-white p-4" aria-labelledby="review-title">
          <h2 id="review-title" className="font-bold">
            レビューを書く
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">レビューは公開用ニックネームで表示されます。1回の通話につき1件投稿できます。</p>
          <ReviewForm sessionId={v.id} />
        </section>
      )}
      {isCustomer && v.hasReview && <p className="mt-6 rounded-lg bg-secondary p-3 text-center text-sm">レビューを投稿済みです。ありがとうございました。</p>}

      <SummarySafety sessionId={v.id} peerName={v.peer.nickname} openReport={sp.report === "1"} />

      <div className="mt-8 grid gap-2">
        {isCustomer ? (
          <>
            <Button asChild size="lg">
              <Link href={`/creators/${v.creator.slug}`}>{v.creator.displayName}さんのページへ</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/mypage/calls">通話履歴を見る</Link>
            </Button>
          </>
        ) : (
          <Button asChild size="lg">
            <Link href="/creator/dashboard">ダッシュボードに戻る</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
