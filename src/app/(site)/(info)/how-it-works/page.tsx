import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  CalendarClock,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  Headphones,
  Mic,
  PhoneCall,
  Receipt,
  Search,
  Smartphone,
  Sparkles,
  ToggleRight,
  UserPlus,
  Wallet,
  Wifi,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHero } from "@/components/info/info-hero";
import { getCurrentUser } from "@/server/auth/session";
import { getSettings } from "@/server/services/settings";
import { splitRevenue } from "@/domain/fees";
import { durationJa, perMinute, yen } from "@/lib/format";

export const metadata: Metadata = {
  title: "ご利用ガイド",
  description: "会員登録から通話、お支払いまでの流れと、出品者として通話を受け付ける方法を、料金の例とあわせてご紹介します。",
};

type Step = { icon: LucideIcon; title: string; body: string };

function Steps({ steps, label }: { steps: Step[]; label: string }) {
  return (
    <ol aria-label={label} className="relative mt-5 grid gap-3 md:grid-cols-5">
      {steps.map(({ icon: Icon, title, body }, i) => (
        <li key={title} className="relative flex gap-4 rounded-2xl border border-border/80 bg-white p-4 shadow-card md:flex-col md:gap-3 md:p-5">
          <div className="flex shrink-0 flex-col items-center gap-2 md:flex-row">
            <span className="grid size-11 place-items-center rounded-2xl bg-brand-gradient text-white shadow-sm">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="text-xs font-bold text-primary tabular">STEP {i + 1}</span>
          </div>
          <div className="min-w-0">
            <p className="font-heading text-base font-bold">{title}</p>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default async function HowItWorksPage() {
  const [s, user] = await Promise.all([getSettings(), getCurrentUser()]);
  const price = s.defaultPricePerMinute;
  const maxMinutes = Math.min(20, s.maxCallMinutes);
  const talkSeconds = Math.min(625, maxMinutes * 60 - 1);
  const billed = Math.min(Math.ceil(talkSeconds / 60), maxMinutes);
  const authorized = price * maxMinutes;
  const charged = price * billed;
  const split = splitRevenue(charged, {
    feeRateBps: s.feeRateBps,
    rounding: s.feeRounding,
    paymentFeeBearer: s.paymentFeeBearer,
    paymentFeeRateBps: s.paymentFeeRateBps,
  });

  const memberSteps: Step[] = [
    { icon: UserPlus, title: "無料で会員登録", body: "メールアドレスとニックネームで登録します。18歳以上の方のみご利用いただけます。" },
    { icon: Search, title: "話し相手をさがす", body: "カテゴリーやキーワードで検索。「今すぐ話せる」表示の出品者には、すぐに申し込めます。" },
    { icon: CreditCard, title: "最大通話時間を選ぶ", body: "通話の上限時間を選び、カードの支払承認を行います。この時点ではまだ請求されません。" },
    { icon: PhoneCall, title: "ブラウザで通話", body: "出品者が応答すると通話が始まります。残り時間は画面に表示され、終了前にもお知らせします。" },
    { icon: Receipt, title: "話した分だけお支払い", body: "請求は実際に話した分だけ。通話後はレビューを書いたり、領収書を確認したりできます。" },
  ];

  const creatorSteps: Step[] = [
    {
      icon: Sparkles,
      title: "出品者登録を申請",
      body: s.publicCreatorSignup ? "マイページから出品者登録を申請します。18歳以上の方が対象です。" : "現在は運営からの招待制です。届いた招待リンクから申請します（18歳以上の方が対象です）。",
    },
    { icon: BadgeCheck, title: "本人確認・口座登録", body: "決済代行事業者（Stripe）の画面で、本人確認と報酬の受取口座を登録します。" },
    { icon: Mic, title: "プロフィールと料金を設定", body: `話せるテーマ、受付時間、1分あたりの料金（${s.minPricePerMinute}〜${s.maxPricePerMinute.toLocaleString("ja-JP")}円）を設定します。${s.requireCreatorReview ? "運営の審査後に公開されます。" : ""}` },
    { icon: ToggleRight, title: "受付中にして待つ", body: "話せるときに「受付中」に切り替えると着信が届きます。予約を受け付けることもできます。" },
    { icon: Wallet, title: "報酬を受け取る", body: `通話料金から運営手数料${s.feeRateBps / 100}%を差し引いた額が報酬です。保留期間（${s.payoutHoldDays}日）の後、口座に送金されます。` },
  ];

  const faqs = [
    { q: "電話番号やメールアドレスは相手に伝わりますか？", a: "いいえ、伝わりません。通話はブラウザ上で中継され、相手に表示されるのはニックネームとアイコンだけです。" },
    { q: "アプリのインストールは必要ですか？", a: "必要ありません。スマートフォンやパソコンのブラウザだけでご利用いただけます。ホーム画面に追加すると、アプリのように開いたり、通知を受け取ったりできます。" },
    { q: "通話は録音されますか？", a: "いいえ。音声は通話のために中継されるだけで、運営者を含め誰にも録音・保存されません。" },
    { q: "出品者が応答しなかった場合は？", a: `出品者が${s.ringTimeoutSeconds}秒以内に応答しなかった場合や、応答を辞退した場合は、料金は一切かかりません。カードの支払承認も解放されます。` },
    { q: "途中で通話をやめたくなったら？", a: "いつでも終了ボタンで通話を終了できます。請求されるのは、終了までに話した分だけです。" },
    { q: "通話中に接続が切れてしまったら？", a: `切断している間は課金が止まります。${s.reconnectGraceSeconds}秒以内に再接続されれば、そのまま通話を続けられます。` },
    { q: "支払い方法と領収書について教えてください。", a: "お支払いはクレジットカードのみです。領収書はマイページの「お支払い・領収書」からいつでも表示・印刷できます。" },
    { q: "予約はどのように使いますか？", a: `出品者のページから、受付可能な日時を選んで予約できます。予約時点では料金はかからず、開始${s.reservationJoinWindowMinutes}分前から通話を開始できます。確定した予約は開始${s.reservationFreeCancelHours}時間前まで無料でキャンセルできます。` },
  ];

  return (
    <>
      <InfoHero
        kicker="ご利用ガイド"
        title={
          <>
            <span className="text-gradient">話したい人と、ブラウザでつながる。</span>
          </>
        }
        lead={`${s.serviceName}の使い方を、購入者・出品者それぞれの流れと料金の例でご紹介します。電話番号の交換も、アプリのインストールも必要ありません。`}
      >
        <nav aria-label="このページの目次" className="mt-6 flex flex-wrap gap-2 text-sm">
          {[
            { href: "#members", label: "購入者の方" },
            { href: "#pricing", label: "料金の例" },
            { href: "#reservation", label: "予約について" },
            { href: "#creators", label: "出品者の方" },
            { href: "#faq", label: "よくある質問" },
          ].map((l) => (
            <a key={l.href} href={l.href} className="rounded-full border border-border/80 bg-white/80 px-3.5 py-1.5 font-medium shadow-card transition hover:border-brand/40 hover:text-primary">
              {l.label}
            </a>
          ))}
        </nav>
      </InfoHero>

      <div className="mx-auto max-w-6xl space-y-14 px-4 py-10">
        <section id="members" aria-labelledby="members-title" className="scroll-mt-20">
          <p className="text-xs font-bold tracking-wider text-primary">FOR MEMBERS</p>
          <h2 id="members-title" className="mt-1 text-xl md:text-2xl">
            購入者の方：通話までの流れ
          </h2>
          <Steps steps={memberSteps} label="購入者の利用手順" />
        </section>

        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 grid gap-6 md:grid-cols-[1fr_1.15fr] md:items-start">
          <div>
            <p className="text-xs font-bold tracking-wider text-primary">PRICING</p>
            <h2 id="pricing-title" className="mt-1 text-xl md:text-2xl">
              料金は「話した分だけ」
            </h2>
            <ul className="mt-4 space-y-3 text-sm leading-7">
              <li className="flex gap-3">
                <CircleDollarSign className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <strong>課金はお互いがつながってから。</strong>呼び出し中や、どちらかの接続が切れている間は課金されません。
                </span>
              </li>
              <li className="flex gap-3">
                <CircleDollarSign className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <strong>1分単位で、1分未満は切り上げ。</strong>開始した1分ごとに、出品者が設定した料金がかかります。
                </span>
              </li>
              <li className="flex gap-3">
                <CircleDollarSign className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <strong>上限は最初に選んだ最大通話時間まで。</strong>時間になると自動で終了するので、使いすぎの心配がありません（最長{s.maxCallMinutes}分）。
                </span>
              </li>
            </ul>
            <p className="mt-4 text-xs text-muted-foreground">
              詳しくは<Link href="/refund-policy" className="font-medium text-primary underline underline-offset-2">キャンセル・返金ポリシー</Link>をご覧ください。
            </p>
          </div>

          <figure className="rounded-3xl border border-border/80 bg-white p-5 shadow-lift md:p-6">
            <figcaption className="font-heading text-base font-bold">料金の例</figcaption>
            <p className="mt-1 text-sm text-muted-foreground">
              {perMinute(price)}の出品者に、最大{maxMinutes}分で申し込んで{durationJa(talkSeconds)}話した場合
            </p>
            <div className="mt-5" aria-hidden>
              <div className="flex h-3 overflow-hidden rounded-full bg-secondary">
                <div className="bg-brand-gradient" style={{ width: `${(billed / maxMinutes) * 100}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground tabular">
                <span>0分</span>
                <span>
                  {billed}分（請求）
                </span>
                <span>{maxMinutes}分（上限）</span>
              </div>
            </div>
            <dl className="mt-5 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">申込み時の支払承認</dt>
                <dd className="tabular">
                  {yen(price)} × {maxMinutes}分 = {yen(authorized)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">通話時間</dt>
                <dd className="tabular">
                  {durationJa(talkSeconds)} → {billed}分
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-border/70 pt-2.5">
                <dt className="font-bold">実際のお支払い</dt>
                <dd className="text-lg font-bold text-primary tabular">{yen(charged)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">使わなかった承認</dt>
                <dd className="tabular text-muted-foreground">{yen(authorized - charged)}（請求されず解放）</dd>
              </div>
            </dl>
            <p className="mt-4 rounded-xl bg-highlight-soft p-3 text-xs leading-6">
              支払承認は、カードの利用枠を一時的に確保するものです。確定するのは実際に話した分だけで、残りは通話終了後に解放されます。
            </p>
          </figure>
        </section>

        <section id="reservation" aria-labelledby="reservation-title" className="scroll-mt-20 rounded-3xl bg-secondary p-5 md:p-8">
          <div className="flex items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white text-primary shadow-card">
              <CalendarClock className="size-6" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="reservation-title" className="text-xl md:text-2xl">
                今すぐ話せないときは「予約」
              </h2>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">
                出品者が受付中でなくても、受付可能な日時を選んで通話を予約できます。
                {s.reservationRequiresApproval ? "出品者が承認すると予約が確定し、" : "予約はすぐに確定し、"}
                開始{s.reservationJoinWindowMinutes}分前になるとマイページの「通話予約」から通話を開始できます。
              </p>
              <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                <li className="rounded-xl bg-white p-3 shadow-card">予約時点では料金はかかりません</li>
                <li className="rounded-xl bg-white p-3 shadow-card">開始{s.reservationFreeCancelHours}時間前まで無料でキャンセル</li>
                <li className="rounded-xl bg-white p-3 shadow-card">開始前にリマインダーでお知らせ</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="creators" aria-labelledby="creators-title" className="scroll-mt-20">
          <p className="text-xs font-bold tracking-wider text-primary">FOR CREATORS</p>
          <h2 id="creators-title" className="mt-1 text-xl md:text-2xl">
            出品者の方：通話を受け付けるまで
          </h2>
          <Steps steps={creatorSteps} label="出品者の利用手順" />
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-border/80 bg-white p-5 shadow-card">
              <p className="font-heading text-base font-bold">報酬の例</p>
              <p className="mt-1 text-sm text-muted-foreground">上の料金の例（{yen(charged)}）の通話の場合</p>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">通話料金</dt>
                  <dd className="tabular">{yen(split.gross)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">運営手数料（{s.feeRateBps / 100}%）</dt>
                  <dd className="tabular">−{yen(split.platformFee)}</dd>
                </div>
                {split.paymentFee > 0 && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">決済手数料</dt>
                    <dd className="tabular">−{yen(split.paymentFee)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4 border-t border-border/70 pt-2">
                  <dt className="font-bold">あなたの報酬</dt>
                  <dd className="text-lg font-bold text-primary tabular">{yen(split.creatorNet)}</dd>
                </div>
              </dl>
            </div>
            <div className="rounded-2xl border border-border/80 bg-white p-5 shadow-card">
              <p className="font-heading text-base font-bold">出品者の安心ポイント</p>
              <ul className="mt-3 space-y-2 text-sm leading-7 text-muted-foreground">
                <li>・電話番号や本名は購入者に伝わりません</li>
                <li>・支払承認が済んだ通話だけが着信するので、未払いの心配がありません</li>
                <li>・不快な相手はブロック・通報でき、運営が対応します</li>
                <li>
                  ・ルールは<Link href="/guidelines" className="font-medium text-primary underline underline-offset-2">出品者ガイドライン</Link>にまとめています
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="env-title">
          <h2 id="env-title" className="text-xl md:text-2xl">
            ご用意いただくもの
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Smartphone, title: "スマホかパソコン", body: "Safari・Chrome・Edge などの最新のブラウザ" },
              { icon: Mic, title: "マイク", body: "通話の開始時にマイクの使用を許可してください" },
              { icon: Headphones, title: "イヤホン（推奨）", body: "声がクリアに聞こえ、周りにも聞こえにくくなります" },
              { icon: Wifi, title: "安定した通信", body: "Wi-Fi や電波の良い場所でのご利用がおすすめです" },
            ].map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3 rounded-2xl border border-border/80 bg-white p-4 shadow-card">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="font-bold">{title}</p>
                  <p className="text-xs leading-6 text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20">
          <h2 id="faq-title" className="text-xl md:text-2xl">
            よくある質問
          </h2>
          <div className="mt-4 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-white shadow-card">
            {faqs.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 font-bold [&::-webkit-details-marker]:hidden">
                  <span className="text-primary" aria-hidden>
                    Q.
                  </span>
                  <span className="min-w-0 flex-1 text-sm md:text-base">{f.q}</span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="px-4 pb-4 pl-11 text-sm leading-7 text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="bg-blush flex flex-col items-start gap-4 rounded-3xl border border-border/80 p-5 md:flex-row md:items-center md:p-7">
          <div className="flex-1">
            <h2 className="text-lg">さっそく話し相手をさがしてみましょう</h2>
            <p className="mt-1 text-sm text-muted-foreground">会員登録は無料です。登録しただけで料金がかかることはありません。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="lg" className="rounded-full px-6">
              <Link href="/creators">
                <Search aria-hidden />
                話し相手をさがす
              </Link>
            </Button>
            {!user && (
              <Button asChild size="lg" variant="outline" className="rounded-full bg-white px-6">
                <Link href="/register">無料会員登録</Link>
              </Button>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
