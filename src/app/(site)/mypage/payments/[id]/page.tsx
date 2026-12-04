import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { PrintButton, ReceiptRecipient } from "@/components/mypage/receipt-tools";
import { hasReceipt, paymentStatus } from "@/components/mypage/labels";
import { requirePageUser } from "@/server/auth/session";
import { getReceipt } from "@/server/services/payments";
import { getSettings } from "@/server/services/settings";
import { isStaff } from "@/domain/permissions";
import { includedTax } from "@/domain/pricing";
import { dateJa, dateTimeJa, durationJa, yen } from "@/lib/format";

export const metadata: Metadata = { title: "領収書", robots: { index: false } };

/** Print only the receipt card: hide site chrome and everything else on the page. */
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 18mm 16mm; }
  html, body { background: white !important; }
  header, footer, nav, [data-sonner-toaster] { display: none !important; }
  body * { visibility: hidden; }
  #receipt, #receipt * { visibility: visible; }
  #receipt { position: absolute; left: 0; top: 0; width: 100%; margin: 0 !important; border: 0 !important; box-shadow: none !important; padding: 0 !important; }
}
`;

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requirePageUser(`/mypage/payments/${id}`);
  const [r, settings] = await Promise.all([getReceipt(user.id, id, isStaff(user.roles)), getSettings()]);
  if (!r) notFound();

  const st = paymentStatus(r.status);
  if (!hasReceipt(r.status, r.receipt_number)) {
    return (
      <PageContainer narrow>
        <PageTitle title="領収書" back="/mypage/payments" />
        <EmptyState
          icon={Receipt}
          title="この決済の領収書はまだ発行できません"
          description={`現在の状態：${st.label}。領収書は通話料金の決済が完了した後に発行されます。`}
          action={
            <Button asChild variant="outline" className="rounded-full">
              <Link href="/mypage/payments">お支払い履歴に戻る</Link>
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const net = r.captured_amount - r.refunded_amount;
  const tax = includedTax(net, settings.taxRateBps);
  const issuer = settings.legal.operatorName ?? settings.serviceName;
  const issuerEmail = settings.legal.email ?? settings.contactEmail;
  const taxPercent = settings.taxRateBps / 100;

  return (
    <PageContainer narrow>
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <PageTitle title="領収書" back="/mypage/payments" actions={<PrintButton />} />

      <section id="receipt" aria-label="領収書" className="rounded-2xl border border-border/80 bg-white p-6 shadow-card md:p-10">
        {r.mode !== "live" && (
          <p className="mb-6 rounded-lg border border-highlight/50 bg-highlight-soft px-3 py-2 text-center text-xs font-bold">
            {r.mode === "demo" ? "疑似決済（デモ・開発用）です。実際の請求は発生していません。" : "テスト決済です。実際の請求は発生していません。"}
          </p>
        )}

        <div className="flex flex-wrap items-start justify-between gap-4">
          <h2 className="text-2xl tracking-[0.4em] md:text-3xl">領収書</h2>
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-xs">
            <dt className="text-muted-foreground">領収番号</dt>
            <dd className="font-mono">{r.receipt_number}</dd>
            <dt className="text-muted-foreground">お支払い日</dt>
            <dd>{dateJa(r.captured_at)}</dd>
            <dt className="text-muted-foreground">発行日</dt>
            <dd>{dateJa(new Date())}</dd>
          </dl>
        </div>

        <div className="mt-8 max-w-sm">
          <ReceiptRecipient initial={r.nickname} />
        </div>

        <div className="mt-8 rounded-xl border-2 border-foreground/80 px-5 py-4 text-center">
          <p className="text-xs text-muted-foreground">金額</p>
          <p className="mt-1 text-3xl font-bold tracking-wide tabular">¥{net.toLocaleString("ja-JP")}-</p>
          <p className="mt-1 text-xs text-muted-foreground tabular">
            （税込・内消費税等 {taxPercent}% ¥{tax.toLocaleString("ja-JP")}）
          </p>
        </div>
        <p className="mt-4 text-sm">但し、音声通話サービス利用料として</p>
        <p className="mt-1 text-sm">上記の金額を正に領収いたしました。</p>

        <table className="mt-8 w-full text-sm">
          <caption className="mb-2 text-left text-xs font-bold text-muted-foreground">明細</caption>
          <tbody className="divide-y divide-border/70 border-y border-border/70">
            <tr>
              <th scope="row" className="w-36 py-2 text-left font-normal text-muted-foreground">
                サービス
              </th>
              <td className="py-2">{settings.serviceName} 音声通話（{r.creator_name}さん）</td>
            </tr>
            <tr>
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                通話日時
              </th>
              <td className="py-2 tabular">{dateTimeJa(r.started_at)}</td>
            </tr>
            <tr>
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                通話時間
              </th>
              <td className="py-2 tabular">{durationJa(r.billable_seconds)}</td>
            </tr>
            <tr>
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                単価 × 課金分数
              </th>
              <td className="py-2 tabular">
                {yen(r.price_per_minute)} × {r.billed_minutes ?? 0}分 = {yen(r.captured_amount)}
              </td>
            </tr>
            {r.refunded_amount > 0 && (
              <tr>
                <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                  返金
                </th>
                <td className="py-2 tabular">−{yen(r.refunded_amount)}</td>
              </tr>
            )}
            <tr>
              <th scope="row" className="py-2 text-left font-bold">
                お支払い合計（税込）
              </th>
              <td className="py-2 font-bold tabular">{yen(net)}</td>
            </tr>
            <tr>
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                お支払い方法
              </th>
              <td className="py-2">クレジットカード</td>
            </tr>
          </tbody>
        </table>
        {r.status === "refunded" && <p className="mt-3 text-xs text-muted-foreground">この決済は全額返金済みです。</p>}

        <div className="mt-10 flex justify-end">
          <div className="text-right text-sm leading-6">
            <p className="font-bold">{issuer}</p>
            {settings.legal.operatorName && <p className="text-xs text-muted-foreground">（{settings.serviceName} 運営）</p>}
            {settings.legal.address && <p className="text-xs">{settings.legal.address}</p>}
            {issuerEmail && <p className="text-xs">{issuerEmail}</p>}
            {settings.legal.invoiceNumber && <p className="text-xs">登録番号：{settings.legal.invoiceNumber}</p>}
          </div>
        </div>
      </section>

      <p className="mt-4 text-xs leading-6 text-muted-foreground print:hidden">
        宛名は自由に変更してから印刷できます（変更内容は保存されません）。印刷画面で「PDFに保存」を選ぶと、PDFとして保存できます。
      </p>
    </PageContainer>
  );
}
