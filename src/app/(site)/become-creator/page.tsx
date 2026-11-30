import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  CalendarClock,
  CircleCheck,
  Globe,
  LayoutDashboard,
  LockKeyhole,
  Mail,
  Mic,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { getSettings } from "@/server/services/settings";
import { getOwnProfile } from "@/server/services/users";
import { getEnv } from "@/server/env";
import { splitRevenue } from "@/domain/fees";
import { yen } from "@/lib/format";
import { CreatorApplyForm } from "./apply-form";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    title: "出品者募集",
    description: `${settings.serviceName}で、あなたの声と時間を必要としている人と話してみませんか。料金は自分で設定でき、好きな時間に受付できます。`,
    alternates: { canonical: "/become-creator" },
  };
}

type Props = { searchParams: Promise<{ invite?: string }> };

function pct(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

export default async function BecomeCreatorPage({ searchParams }: Props) {
  const [sp, user, settings] = await Promise.all([searchParams, getCurrentUser(), getSettings()]);
  const invite = typeof sp.invite === "string" && sp.invite.length > 0 && sp.invite.length <= 200 ? sp.invite : null;
  const selfPath = `/become-creator${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`;
  const own = user && !user.creatorId ? await getOwnProfile(user.id) : null;

  const examplePrice = settings.defaultPricePerMinute;
  const exampleMinutes = 10;
  const example = splitRevenue(examplePrice * exampleMinutes, {
    feeRateBps: settings.feeRateBps,
    rounding: settings.feeRounding,
    paymentFeeBearer: settings.paymentFeeBearer,
    paymentFeeRateBps: settings.paymentFeeRateBps,
  });
  const creatorShareBps = 10000 - settings.feeRateBps - (settings.paymentFeeBearer === "creator" ? settings.paymentFeeRateBps : 0);

  const benefits: { icon: LucideIcon; title: string; body: string }[] = [
    {
      icon: Wallet,
      title: "料金は自分で決められる",
      body: `1分あたり${settings.minPricePerMinute.toLocaleString("ja-JP")}〜${settings.maxPricePerMinute.toLocaleString("ja-JP")}円の範囲で自由に設定できます。`,
    },
    { icon: CalendarClock, title: "好きな時間に受付", body: "「受付中」にした時間だけ着信が届きます。曜日ごとの予約受付時間も設定できます。" },
    { icon: Globe, title: "あなた専用のページ", body: "SNSやYouTubeのプロフィールに載せられる専用URLで、ファンを直接招待できます。" },
    { icon: LockKeyhole, title: "個人情報は非公開", body: "電話番号や本名、メールアドレスが相手に表示されることはありません。" },
    { icon: ShieldCheck, title: "ブロック・通報で安心", body: "迷惑な相手はワンタップでブロック。運営が通報内容を確認して対応します。" },
    { icon: Mic, title: "ブラウザだけで通話", body: "アプリのインストールは不要。スマートフォンのブラウザから着信に応答できます。" },
  ];

  const steps = [
    { title: "出品者登録", body: "表示名とプロフィールURLを決めて登録します（このページ）。" },
    { title: "プロフィール作成", body: "写真・自己紹介・カテゴリー・料金を設定します。" },
    { title: "本人確認", body: "決済代行会社（Stripe）で本人確認と報酬の受取口座を登録します。" },
    { title: "運営の審査", body: settings.requireCreatorReview ? "プロフィール内容を運営が確認します。" : "プロフィールを申請すると自動で公開準備が整います。" },
    { title: "受付開始", body: "ダッシュボードで「受付中」にすると、着信を受けられます。" },
  ];

  return (
    <>
      <section className="bg-dusk border-b border-border/60">
        <div className="mx-auto max-w-4xl px-4 py-10 md:py-14">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-white/70 px-3 py-1 text-xs font-bold text-primary backdrop-blur">
            <Mic className="size-3.5" aria-hidden />
            出品者募集
          </p>
          <h1 className="mt-4 text-[1.75rem] leading-snug md:text-4xl md:leading-tight">
            <span className="text-gradient">あなたの声で、</span>
            <br />
            誰かの「話したい」に応える。
          </h1>
          <p className="mt-4 max-w-2xl text-sm text-muted-foreground md:text-base">
            {settings.serviceName}は、1分単位で音声通話ができるサービスです。聞き上手な方、趣味や仕事の話ができる方、誰かを励ましたい方を募集しています。
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/80 bg-white/85 p-4 shadow-card backdrop-blur">
              <p className="text-xs text-muted-foreground">あなたの報酬</p>
              <p className="mt-1 font-heading text-2xl font-bold text-primary tabular">通話料金の{pct(creatorShareBps)}</p>
            </div>
            <div className="rounded-2xl border border-white/80 bg-white/85 p-4 shadow-card backdrop-blur">
              <p className="text-xs text-muted-foreground">運営手数料</p>
              <p className="mt-1 font-heading text-2xl font-bold tabular">{pct(settings.feeRateBps)}</p>
              {settings.paymentFeeBearer === "creator" && (
                <p className="text-xs text-muted-foreground">別途、決済手数料{pct(settings.paymentFeeRateBps)}</p>
              )}
            </div>
            <div className="rounded-2xl border border-white/80 bg-white/85 p-4 shadow-card backdrop-blur">
              <p className="text-xs text-muted-foreground">登録料・月額費用</p>
              <p className="mt-1 font-heading text-2xl font-bold tabular">0円</p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-4xl space-y-10 px-4 py-8">
        <section aria-labelledby="apply-title" className="scroll-mt-20" id="apply">
          <div className="rounded-3xl border border-border/80 bg-white p-5 shadow-lift md:p-7">
            <h2 id="apply-title" className="text-lg font-bold md:text-xl">
              出品者登録
            </h2>
            {invite && !user?.creatorId && (
              <p className="mt-3 flex items-start gap-2 rounded-xl bg-brand-soft p-3 text-sm">
                <Mail className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>招待リンクから開いています。招待メールを受け取ったメールアドレスのアカウントで登録してください。</span>
              </p>
            )}
            <div className="mt-4">
              {!user ? (
                <div className="grid gap-4">
                  <p className="text-sm text-muted-foreground">出品者登録には会員登録（無料）が必要です。登録済みの方はログインしてください。</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button asChild size="lg" className="rounded-full">
                      <Link href={`/register?next=${encodeURIComponent(selfPath)}`}>無料会員登録して始める</Link>
                    </Button>
                    <Button asChild size="lg" variant="outline" className="rounded-full">
                      <Link href={`/login?next=${encodeURIComponent(selfPath)}`}>ログイン</Link>
                    </Button>
                  </div>
                  {invite && (
                    <p className="text-xs text-muted-foreground">はじめての方は、会員登録とメールアドレスの確認が終わったあと、もう一度招待メールのリンクを開いてください。</p>
                  )}
                  {!settings.publicCreatorSignup && !invite && (
                    <p className="text-xs text-muted-foreground">現在、出品者は運営からの招待制で募集しています。招待メールのリンクからお手続きください。</p>
                  )}
                </div>
              ) : user.creatorId ? (
                <div className="flex flex-col items-start gap-3 rounded-2xl bg-success-soft p-4 sm:flex-row sm:items-center">
                  <CircleCheck className="size-6 shrink-0 text-success" aria-hidden />
                  <p className="flex-1 text-sm">既に出品者として登録されています。ダッシュボードから準備状況を確認できます。</p>
                  <Button asChild className="rounded-full">
                    <Link href="/creator/dashboard">
                      <LayoutDashboard aria-hidden />
                      ダッシュボードへ
                    </Link>
                  </Button>
                </div>
              ) : !user.termsAccepted || !user.ageConfirmed ? (
                <div className="grid gap-3">
                  <p className="text-sm text-muted-foreground">出品者登録の前に、利用規約への同意と年齢確認を完了してください。</p>
                  <Button asChild size="lg" className="rounded-full sm:w-fit">
                    <Link href={`/onboarding?next=${encodeURIComponent(selfPath)}`}>同意・年齢確認へ進む</Link>
                  </Button>
                </div>
              ) : user.status !== "active" ? (
                <p className="rounded-xl bg-danger-soft p-3 text-sm text-destructive">アカウントが利用停止中のため、出品者登録はできません。</p>
              ) : !settings.publicCreatorSignup && !invite ? (
                <div className="rounded-2xl bg-secondary p-4 text-sm">
                  <p className="font-bold">現在、出品者の一般募集は行っていません（招待制）</p>
                  <p className="mt-1 text-muted-foreground">
                    運営から招待メールを受け取った方は、メールに記載されたリンクから登録してください。
                    {settings.contactEmail && (
                      <>
                        出品をご希望の方は
                        <a href={`mailto:${settings.contactEmail}`} className="text-primary underline">
                          {settings.contactEmail}
                        </a>
                        までお問い合わせください。
                      </>
                    )}
                  </p>
                </div>
              ) : (
                <CreatorApplyForm
                  defaultDisplayName={user.nickname}
                  defaultDateOfBirth={own?.date_of_birth ?? null}
                  inviteToken={invite}
                  profileBaseUrl={getEnv().appUrl}
                />
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="benefits-title">
          <h2 id="benefits-title" className="mb-4 text-lg font-bold">
            出品者になるメリット
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {benefits.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-2xl border border-border/80 bg-white p-5 shadow-card">
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-primary">
                  <Icon className="size-6" aria-hidden />
                </span>
                <p className="mt-3 font-heading text-base font-bold">{title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="fee-title" className="rounded-3xl border border-border/80 bg-white p-5 shadow-card md:p-7">
          <h2 id="fee-title" className="text-lg font-bold">
            報酬のしくみ
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            通話料金から運営手数料（{pct(settings.feeRateBps)}）
            {settings.paymentFeeBearer === "creator" && `と決済手数料（${pct(settings.paymentFeeRateBps)}）`}
            を差し引いた金額があなたの報酬になります。課金は双方の音声がつながってから始まり、1分未満は切り上げて計算されます。
          </p>
          <div className="mt-4 rounded-2xl bg-highlight-soft p-4">
            <p className="text-sm font-bold">
              例：{examplePrice.toLocaleString("ja-JP")}円/分で{exampleMinutes}分間話した場合
            </p>
            <dl className="mt-3 grid gap-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">通話料金</dt>
                <dd className="tabular">{yen(example.gross)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">運営手数料</dt>
                <dd className="tabular">−{yen(example.platformFee)}</dd>
              </div>
              {example.paymentFee > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">決済手数料</dt>
                  <dd className="tabular">−{yen(example.paymentFee)}</dd>
                </div>
              )}
              <div className="mt-1 flex justify-between gap-3 border-t border-highlight/30 pt-2 font-bold">
                <dt>あなたの報酬</dt>
                <dd className="text-lg text-primary tabular">{yen(example.creatorNet)}</dd>
              </div>
            </dl>
          </div>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>報酬は通話から{settings.payoutHoldDays}日間の確定期間を経て出金可能になります（返金・不正利用への備え）。</li>
            <li>出金可能額が{yen(settings.minPayoutAmount)}以上になると、登録した口座へ自動で振り込まれます。</li>
            <li>報酬の受け取りと本人確認は、決済代行会社 Stripe を通じて行います。</li>
          </ul>
        </section>

        <section aria-labelledby="steps-title">
          <h2 id="steps-title" className="mb-4 text-lg font-bold">
            受付開始までの流れ
          </h2>
          <ol className="grid gap-3 md:grid-cols-5">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-border/80 bg-white p-4 shadow-card">
                <span className="grid size-8 place-items-center rounded-full bg-brand-gradient text-sm font-bold text-white tabular" aria-hidden>
                  {i + 1}
                </span>
                <p className="mt-2 font-heading text-sm font-bold">
                  <span className="sr-only">ステップ{i + 1}：</span>
                  {s.title}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="rules-title" className="rounded-3xl bg-secondary p-5 md:p-7">
          <h2 id="rules-title" className="flex items-center gap-2 text-lg font-bold">
            <BadgeCheck className="size-5 text-primary" aria-hidden />
            ご登録の条件
          </h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {[
              "18歳以上で、本人確認書類をお持ちの方",
              "日本国内の銀行口座で報酬を受け取れる方",
              "性的なサービス・出会いの斡旋・外部連絡先の交換を行わない方",
              "AIで生成した画像や音声を利用する場合、その旨をプロフィールに明記できる方",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2">
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            詳しくは
            <Link href="/creator-terms" className="text-primary underline">
              出品者利用規約
            </Link>
            をご確認ください。
          </p>
        </section>
      </div>
    </>
  );
}
