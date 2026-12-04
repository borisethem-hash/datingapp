import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  Ban,
  ChevronRight,
  CreditCard,
  Eye,
  Flag,
  HeartHandshake,
  Lock,
  MicOff,
  PhoneCall,
  PhoneOff,
  ShieldAlert,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHero } from "@/components/info/info-hero";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = {
  title: "安心・安全への取り組み",
  description: "連絡先が伝わらない設計、通話の非録音、出品者の本人確認、通報・ブロック機能など、安心してご利用いただくための取り組みをご紹介します。",
};

const PILLARS = [
  { icon: PhoneOff, title: "連絡先は相手に伝わりません", body: "通話はブラウザ上で中継されます。電話番号・メールアドレス・本名が相手に表示されることはありません。" },
  { icon: MicOff, title: "通話は録音しません", body: "音声は通話のためにリアルタイムで中継されるだけで、運営者を含め誰にも録音・保存されません。" },
  { icon: BadgeCheck, title: "出品者は本人確認済み", body: "出品者は決済代行事業者による本人確認と、運営による審査を通過した方だけが通話を受け付けます。" },
  { icon: UserRoundCheck, title: "18歳以上の方だけ", body: "会員登録時に生年月日を確認し、18歳未満の方の利用をお断りしています。" },
  { icon: CreditCard, title: "カード情報は保存しません", body: "決済は国際的なセキュリティ基準に準拠した決済代行事業者が処理します。請求は実際に話した分だけです。" },
  { icon: Eye, title: "運営が見守っています", body: "通報やプロフィールの内容を運営スタッフが確認し、規約違反には利用停止などの措置を行います。" },
];

const STEPS = [
  { icon: ShieldAlert, title: "すぐに通話を終了", body: "通話画面の「通報・緊急終了」を押すと、その場で通話を終了できます。終了までの通話分以外は請求されません。" },
  { icon: Ban, title: "相手をブロック", body: "ブロックした相手とは、今後お互いに通話や予約ができなくなります。相手にブロックしたことは通知されません。" },
  { icon: Flag, title: "運営へ通報", body: "通報の内容は運営スタッフが確認します。通報したことや、あなたの情報が相手に伝わることはありません。" },
];

const TIPS = [
  "本名、住所、勤務先、学校名など、個人を特定できる情報は話さないようにしましょう。",
  "「別のアプリで話そう」「直接会おう」と誘われても応じず、通報してください。",
  "通話の外でお金やギフトを求められた場合は、絶対に支払わないでください。",
  "つらい気持ちが強いときは、ひとりで抱え込まず、下記の公的な相談窓口もご利用ください。",
];

const HOTLINES = [
  { name: "緊急の事件・事故", number: "110", note: "身の危険を感じたときは、ためらわずに通報してください" },
  { name: "警察相談専用電話", number: "#9110", note: "緊急ではないが、警察に相談したいとき" },
  { name: "消費者ホットライン", number: "188", note: "お金や契約のトラブルについて、お近くの消費生活センター等につながります" },
  { name: "こころの健康相談統一ダイヤル", number: "0570-064-556", note: "お住まいの地域の公的な相談窓口につながります" },
  { name: "よりそいホットライン", number: "0120-279-338", note: "暮らしの困りごとや悩みを24時間受け付けています" },
];

export default async function SafetyPage() {
  const s = await getSettings();
  return (
    <>
      <InfoHero
        kicker="安心・安全への取り組み"
        title="安心して話せる場所であるために"
        lead={`${s.serviceName}は、知らない人とでも安心して話せることを大切にしています。連絡先が伝わらない設計と、運営による見守りで、会員と出品者の両方を守ります。`}
        icon={ShieldCheck}
      />

      <div className="mx-auto max-w-5xl space-y-12 px-4 py-10">
        <section aria-labelledby="pillars-title">
          <h2 id="pillars-title" className="text-xl md:text-2xl">
            6つの約束
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-2xl border border-border/80 bg-white p-5 shadow-card">
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-primary">
                  <Icon className="size-6" aria-hidden />
                </span>
                <p className="mt-3 font-heading text-base font-bold">{title}</p>
                <p className="mt-1 text-sm leading-7 text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="trouble-title" className="rounded-3xl bg-secondary p-5 md:p-8">
          <h2 id="trouble-title" className="text-xl md:text-2xl">
            通話中に困ったときは
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">不快に感じたら、無理に通話を続ける必要はありません。次の操作はいつでも行えます。</p>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="relative rounded-2xl bg-white p-5 shadow-card">
                <div className="flex items-center gap-2">
                  <span className="inline-flex rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-primary">STEP {i + 1}</span>
                  <Icon className="ml-auto size-5 text-primary" aria-hidden />
                </div>
                <p className="mt-2 font-heading text-base font-bold">{title}</p>
                <p className="mt-1 text-sm leading-7 text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-muted-foreground">通話が終わった後も、通話の結果画面や通話履歴から相手のブロック・通報ができます。</p>
        </section>

        <section aria-labelledby="tips-title" className="grid gap-6 md:grid-cols-[1fr_1.1fr]">
          <div>
            <h2 id="tips-title" className="text-xl md:text-2xl">
              自分を守るためのヒント
            </h2>
            <ul className="mt-4 space-y-3">
              {TIPS.map((t) => (
                <li key={t} className="flex gap-3 rounded-2xl border border-border/80 bg-white p-4 text-sm leading-7 shadow-card">
                  <Lock className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl border border-border/80 bg-white p-5 shadow-card md:p-6">
            <h2 className="flex items-center gap-2 text-lg">
              <HeartHandshake className="size-5 text-primary" aria-hidden />
              公的な相談窓口
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">{s.serviceName}の運営とは関係のない、外部の公的な窓口です。</p>
            <ul className="mt-4 divide-y divide-border/70">
              {HOTLINES.map((h) => (
                <li key={h.name} className="flex items-start gap-3 py-3">
                  <PhoneCall className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">{h.name}</p>
                    <p className="text-xs text-muted-foreground">{h.note}</p>
                  </div>
                  <a href={`tel:${h.number}`} className="shrink-0 rounded-full bg-brand-soft px-3 py-1 text-sm font-bold text-primary tabular hover:underline">
                    {h.number}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-muted-foreground">番号・受付時間は変更される場合があります。最新の情報は各機関の公式サイトでご確認ください。</p>
          </div>
        </section>

        <section aria-labelledby="ops-title">
          <h2 id="ops-title" className="text-xl md:text-2xl">
            運営の取り組み
          </h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {[
              { title: "通報への対応", body: "通報は運営スタッフが内容と通話の接続記録を確認し、規約違反が認められた場合は、警告・利用停止などの措置を行います。悪質な違反には、報酬の支払保留や永久停止で対応します。" },
              { title: "プロフィールの確認", body: "出品者のプロフィールや画像に、連絡先や性的な表現、他人の写真などが含まれていないかを確認しています。AIで生成した画像には、その旨の表示を義務付けています。" },
              { title: "不正な決済の防止", body: "決済は実際に話した分だけを確定する仕組みで、承認額を超える請求は行われません。不審な決済や二重請求が見つかった場合は返金で対応します。" },
              { title: "情報の管理", body: "管理画面へのログインには多要素認証を義務付け、管理操作はすべて記録しています。IPアドレスは復元できない形で保存しています。" },
            ].map((o) => (
              <div key={o.title} className="rounded-2xl border border-border/80 bg-white p-5 shadow-card">
                <p className="font-heading text-base font-bold">{o.title}</p>
                <p className="mt-1 text-sm leading-7 text-muted-foreground">{o.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-blush flex flex-col gap-4 rounded-3xl border border-border/80 p-5 md:flex-row md:items-center md:p-7">
          <div className="flex-1">
            <h2 className="text-lg">ルールと方針</h2>
            <p className="mt-1 text-sm text-muted-foreground">禁止している行為や本人確認の方法について、詳しくはこちらをご覧ください。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { href: "/prohibited", label: "禁止事項" },
              { href: "/verification-policy", label: "本人確認方針" },
              { href: "/privacy", label: "プライバシーポリシー" },
            ].map((l) => (
              <Button key={l.href} asChild variant="outline" className="rounded-full bg-white">
                <Link href={l.href}>
                  {l.label}
                  <ChevronRight aria-hidden />
                </Link>
              </Button>
            ))}
            <Button asChild className="rounded-full">
              <Link href="/contact?category=report">運営に相談する</Link>
            </Button>
          </div>
        </section>
      </div>
    </>
  );
}
