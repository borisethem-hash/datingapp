import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, CreditCard, FlaskConical, Inbox, LayoutDashboard, LogIn, PhoneCall, Shield, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHero } from "@/components/info/info-hero";
import { getEnv } from "@/server/env";
import { getCurrentUser } from "@/server/auth/session";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/server/demo/seed";
import { demoQuickLogin } from "@/app/(site)/(auth)/demo-actions";

export const metadata: Metadata = { title: "デモの使い方", robots: { index: false, follow: false } };

const ACCOUNTS = [
  { role: "customer", label: "購入者", icon: UserRound, body: "出品者をさがして通話・予約・レビューを試せます。" },
  { role: "creator", label: "出品者（みい）", icon: LayoutDashboard, body: "受付の切り替え、着信の応答、売上の確認ができます。" },
  { role: "admin", label: "管理者", icon: Shield, body: "設定、出品者の審査、返金、売上の管理画面を確認できます。" },
  { role: "moderator", label: "運営スタッフ", icon: Shield, body: "通報の確認やモデレーションの画面を確認できます。" },
] as const;

export default async function DemoGuidePage() {
  if (!getEnv().demoMode) notFound();
  const user = await getCurrentUser();

  return (
    <>
      <InfoHero
        kicker="デモの使い方"
        title="デモ環境へようこそ"
        icon={FlaskConical}
        lead="このサイトはデモモードで動作しています。表示されている出品者・レビュー・売上はすべて架空のデータで、決済・通話・メール送信は疑似処理です。実際の請求や送金は一切発生しません。"
      />
      <div className="mx-auto max-w-5xl space-y-10 px-4 py-10">
        <section aria-labelledby="accounts-title">
          <h2 id="accounts-title" className="text-xl md:text-2xl">
            デモアカウント
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            ボタンを押すとそのアカウントでログインします。メールアドレスとパスワードでログインする場合、パスワードはすべて
            <code className="mx-1 rounded bg-secondary px-1.5 py-0.5 font-mono text-foreground">{DEMO_PASSWORD}</code>
            です。
          </p>
          {user && <p className="mt-2 text-xs text-muted-foreground">現在「{user.nickname}」としてログイン中です。別のアカウントのボタンを押すと切り替わります。</p>}
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {ACCOUNTS.map(({ role, label, icon: Icon, body }) => (
              <li key={role} className="flex flex-col rounded-2xl border border-border/80 bg-white p-5 shadow-card">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="font-bold">{label}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">{DEMO_ACCOUNTS[role]}</p>
                  </div>
                </div>
                <p className="mt-3 flex-1 text-sm text-muted-foreground">{body}</p>
                <form action={demoQuickLogin.bind(null, role)} className="mt-4">
                  <Button type="submit" variant="outline" className="w-full rounded-full">
                    <LogIn aria-hidden />
                    {label}でログイン
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="try-title">
          <h2 id="try-title" className="text-xl md:text-2xl">
            試してみること
          </h2>
          <ol className="mt-4 grid gap-3 md:grid-cols-2">
            {[
              {
                icon: PhoneCall,
                title: "1. 通話してみる",
                body: "購入者でログインし、「今すぐ話せる」出品者のページから最大通話時間を選んで申し込みます。デモの出品者は自動で応答し、通話・課金・精算までの流れを体験できます。",
                href: "/creators?online=1",
                cta: "今すぐ話せる人を見る",
              },
              {
                icon: CreditCard,
                title: "2. 疑似決済を確認する",
                body: "決済画面ではカード入力の代わりに「支払いを承認する（デモ）」か「カード拒否をシミュレートする」を選べます。通話後はマイページの「お支払い・領収書」で確定金額と領収書を確認できます。",
                href: "/mypage/payments",
                cta: "お支払い・領収書",
              },
              {
                icon: CalendarClock,
                title: "3. 予約してみる",
                body: "出品者のページから日時を選んで予約を申請します。出品者アカウントでログインすると、承認・お断りの操作を試せます。",
                href: "/mypage/reservations",
                cta: "通話予約を見る",
              },
              {
                icon: Inbox,
                title: "4. メールを確認する",
                body: "デモモードではメールは送信されず、デモ用メールボックスに保存されます。パスワード再設定などのメールのリンクもここから開けます。",
                href: "/demo/mailbox",
                cta: "メールボックスを開く",
              },
            ].map(({ icon: Icon, title, body, href, cta }) => (
              <li key={title} className="flex flex-col rounded-2xl border border-border/80 bg-white p-5 shadow-card">
                <p className="flex items-center gap-2 font-heading text-base font-bold">
                  <Icon className="size-5 text-primary" aria-hidden />
                  {title}
                </p>
                <p className="mt-2 flex-1 text-sm leading-7 text-muted-foreground">{body}</p>
                <Link href={href} className="mt-3 text-sm font-bold text-primary hover:underline">
                  {cta} →
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-3xl bg-secondary p-5 text-sm leading-7 md:p-7">
          <h2 className="text-lg">デモモードについての注意</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>データはこのサーバー内の組み込みデータベースに保存されます。サーバーの再起動や再デプロイで初期状態に戻る場合があります。</li>
            <li>通話は疑似的な接続で、実際の音声は送受信されません（マイクの確認画面は実際に動作します）。</li>
            <li>本番環境（DEMO_MODE=false）では、このページとデモ用メールボックスは表示されません。</li>
          </ul>
        </section>
      </div>
    </>
  );
}
