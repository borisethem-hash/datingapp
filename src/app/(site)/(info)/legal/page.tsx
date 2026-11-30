import type { Metadata } from "next";
import Link from "next/link";
import { DocNote, DocPage, type DocSection } from "@/components/info/doc-layout";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "特定商取引法に基づく表記", description: "特定商取引法に基づく事業者情報・販売条件の表記です。" };

const DISCLOSE = "請求があった場合に遅滞なく開示します";

type Row = { label: string; value: React.ReactNode | null };

export default async function LegalPage() {
  const s = await getSettings();
  const l = s.legal;
  const email = l.email ?? s.contactEmail;

  const rows: Row[] = [
    { label: "販売事業者", value: l.operatorName },
    { label: "運営統括責任者", value: l.representative },
    { label: "所在地", value: l.address },
    {
      label: "電話番号",
      value: l.phone ? (
        <>
          {l.phone}
          <span className="mt-1 block text-xs text-muted-foreground">サービスに関するお問い合わせは、お問い合わせフォームからお願いいたします。</span>
        </>
      ) : null,
    },
    { label: "メールアドレス", value: email },
    {
      label: "お問い合わせ",
      value: (
        <>
          <Link href="/contact">お問い合わせフォーム</Link>
          <span className="mt-1 block text-xs text-muted-foreground">{l.businessHours ? `受付時間：${l.businessHours}` : "フォームは24時間受け付けています。回答は順次お送りします。"}</span>
        </>
      ),
    },
    {
      label: "販売価格",
      value: (
        <>
          各出品者のページに表示された1分あたりの料金（税込）に、課金対象となる通話分数を乗じた金額です。
          <span className="mt-1 block text-xs text-muted-foreground">
            1分あたりの料金は、出品者ごとに{s.minPricePerMinute.toLocaleString("ja-JP")}円〜{s.maxPricePerMinute.toLocaleString("ja-JP")}円の範囲で設定されています。
          </span>
        </>
      ),
    },
    {
      label: "商品代金以外の必要料金",
      value: l.additionalFees ?? "本サービスの閲覧及び通話に必要なインターネット接続料金・通信料金は、お客様のご負担となります。",
    },
    { label: "支払方法", value: "クレジットカード（決済画面に表示される各種ブランドをご利用いただけます）" },
    {
      label: "支払時期",
      value:
        l.paymentTiming ??
        "通話の申込み時に、最大通話時間分の金額についてクレジットカードの支払承認（与信）を行い、通話の終了時に実際の通話料金のみを確定して請求します。カード会社からの引き落とし日は、お客様とカード会社との契約によります。",
    },
    {
      label: "役務の提供時期",
      value:
        l.serviceTiming ??
        `支払承認の完了後、出品者が着信に応答した時点から通話をご利用いただけます。予約による通話は、予約開始時刻の${s.reservationJoinWindowMinutes}分前から開始できます。`,
    },
    {
      label: "申込みの撤回・返金",
      value: (
        <>
          役務の性質上、通話の開始後に申込みを撤回すること、及び利用済みの通話料金を返金することはできません。出品者が応答しなかった場合など通話が成立しなかったときは、料金は発生しません。予約のキャンセル、返金の対象となる場合については
          <Link href="/refund-policy">キャンセル・返金ポリシー</Link>
          をご確認ください。
        </>
      ),
    },
    {
      label: "動作環境",
      value: "最新版の Safari（iPhone / iPad）、Google Chrome（Android / パソコン）、Microsoft Edge 等のブラウザ。通話にはマイクの使用許可が必要です。",
    },
    { label: "販売条件", value: "18歳以上の方に限り、会員登録のうえご利用いただけます。" },
  ];

  const sections: DocSection[] = [
    {
      id: "table",
      title: "事業者情報・販売条件",
      content: (
        <dl className="mt-1 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-white shadow-card">
          {rows.map((r) => (
            <div key={r.label} className="grid gap-1 px-4 py-3.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="text-sm font-bold text-foreground">{r.label}</dt>
              <dd className="text-sm leading-7">{r.value ?? <span className="text-muted-foreground">{DISCLOSE}</span>}</dd>
            </div>
          ))}
        </dl>
      ),
    },
  ];

  return (
    <DocPage
      title="特定商取引法に基づく表記"
      currentHref="/legal"
      version={s.termsVersion}
      lead={<p>{s.serviceName}における通話サービスの販売条件等を、特定商取引に関する法律第11条に基づき表示します。</p>}
      sections={sections}
    >
      <DocNote>
        「{DISCLOSE}」と記載している項目は、お問い合わせフォームからご請求いただいた場合に、電子メール等により遅滞なくお知らせします。
      </DocNote>
    </DocPage>
  );
}
