import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CreditCard, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle, StatCard, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { CardManager } from "@/components/mypage/card-manager";
import { hasReceipt, paymentStatus } from "@/components/mypage/labels";
import { requirePageUser } from "@/server/auth/session";
import { listCustomerPayments } from "@/server/services/payments";
import { jstDateString } from "@/domain/time";
import { dateTimeJa, perMinute, yen } from "@/lib/format";

export const metadata: Metadata = { title: "お支払い・領収書", robots: { index: false } };

const SETTLED = ["captured", "partially_refunded", "refunded"];

export default async function PaymentsPage() {
  const user = await requirePageUser("/mypage/payments");
  const rows = await listCustomerPayments(user.id);
  const thisMonth = jstDateString(new Date()).slice(0, 7);
  const settled = rows.filter((p) => SETTLED.includes(p.status));
  const monthTotal = settled
    .filter((p) => p.captured_at && jstDateString(new Date(p.captured_at)).slice(0, 7) === thisMonth)
    .reduce((sum, p) => sum + p.captured_amount - p.refunded_amount, 0);
  const refundTotal = settled.reduce((sum, p) => sum + p.refunded_amount, 0);

  return (
    <PageContainer narrow>
      <PageTitle title="お支払い・領収書" back="/mypage" description="通話料金のお支払い履歴です。決済が完了した通話の領収書を表示・印刷できます。" />

      <section aria-labelledby="cards-title" className="mb-6 rounded-2xl border border-border/80 bg-white p-5 shadow-card">
        <h2 id="cards-title" className="mb-3 text-base font-bold">
          登録済みのカード
        </h2>
        <CardManager />
      </section>

      {rows.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="お支払いの履歴はまだありません"
          description="通話の申し込み時のカード承認と、通話後の確定金額がここに表示されます。"
          action={
            <Button asChild className="rounded-full">
              <Link href="/creators">話し相手をさがす</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="今月のお支払い" value={yen(monthTotal)} className="rounded-2xl border-border/80 shadow-card" />
            <StatCard label="決済完了の件数" value={`${settled.length}件`} className="rounded-2xl border-border/80 shadow-card" />
            {refundTotal > 0 && <StatCard label="返金の合計" value={yen(refundTotal)} className="rounded-2xl border-border/80 shadow-card" />}
          </div>

          <ul className="grid gap-3">
            {rows.map((p) => {
              const st = paymentStatus(p.status);
              const isSettled = SETTLED.includes(p.status);
              const net = p.captured_amount - p.refunded_amount;
              const receipt = hasReceipt(p.status, p.receipt_number);
              return (
                <li key={p.id} className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="truncate font-bold">{p.creator_name}さんとの通話</p>
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                        {p.mode !== "live" && <StatusPill>{p.mode === "demo" ? "デモ" : "テスト決済"}</StatusPill>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular">
                        {dateTimeJa(p.captured_at ?? p.created_at)}・{perMinute(p.price_per_minute)}
                        {p.billed_minutes ? ` × ${p.billed_minutes}分` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {isSettled ? (
                        <>
                          <p className="text-lg font-bold text-primary tabular">{yen(net)}</p>
                          {p.refunded_amount > 0 && <p className="text-[11px] text-muted-foreground tabular">うち返金 {yen(p.refunded_amount)}</p>}
                        </>
                      ) : p.status === "authorized" || p.status === "capture_failed" || p.status === "processing" ? (
                        <>
                          <p className="text-sm font-bold tabular">精算前</p>
                          <p className="text-[11px] text-muted-foreground tabular">承認額 {yen(p.authorized_amount)}</p>
                        </>
                      ) : (
                        <>
                          <p className="font-bold text-muted-foreground tabular">{yen(0)}</p>
                          {p.status === "canceled" && <p className="text-[11px] text-muted-foreground">承認は解放済み</p>}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                    {receipt ? (
                      <Button asChild size="sm" variant="outline" className="rounded-full">
                        <Link href={`/mypage/payments/${p.id}`}>
                          <Receipt aria-hidden />
                          領収書を表示
                        </Link>
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">{isSettled ? "" : "領収書は決済の完了後に発行されます"}</span>
                    )}
                    {p.receipt_number && <span className="font-mono text-[11px] text-muted-foreground">{p.receipt_number}</span>}
                    <Link href={`/call/${p.call_session_id}/summary`} className="ml-auto inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline">
                      通話の詳細
                      <ChevronRight className="size-3.5" aria-hidden />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-6 text-xs leading-6 text-muted-foreground">
            カードの支払承認（与信）は、通話の終了後に確定金額を除いて解放されます。明細への反映時期はカード会社によって異なります。返金については
            <Link href="/refund-policy" className="mx-0.5 font-medium text-primary underline underline-offset-2">
              キャンセル・返金ポリシー
            </Link>
            をご覧ください。
          </p>
        </>
      )}
    </PageContainer>
  );
}
