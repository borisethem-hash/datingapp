import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Circle, CircleAlert, CircleCheck, Clock, FlaskConical, Landmark, ShieldCheck, Wrench } from "lucide-react";
import { PageContainer, PageTitle } from "@/components/common/page";
import { Panel, ProfileStatusPill, VerificationPill } from "@/components/creator/status";
import { RefreshStatusButton, StartOnboardingButton } from "@/components/creator/verification-actions";
import { IdentityPanel } from "@/components/identity/identity-panel";
import { requirePageCreator } from "@/server/auth/session";
import { getEnv, getServiceStatus, stripeMode } from "@/server/env";
import { getIdentityState } from "@/server/services/identity";
import { getSettings } from "@/server/services/settings";
import { getOwnProfile } from "@/server/services/users";
import { getVerificationState, stripeIdentity, syncConnectedAccount } from "@/server/services/verification";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "本人確認・受取口座" };

type Props = { searchParams: Promise<{ return?: string; refresh?: string }> };

type StepState = "done" | "progress" | "action" | "todo";

function StepIcon({ state }: { state: StepState }) {
  if (state === "done") return <CircleCheck className="size-5 shrink-0 text-success" aria-label="完了" />;
  if (state === "progress") return <Clock className="size-5 shrink-0 text-primary" aria-label="確認中" />;
  if (state === "action") return <CircleAlert className="size-5 shrink-0 text-warning" aria-label="対応が必要" />;
  return <Circle className="size-5 shrink-0 text-muted-foreground/60" aria-label="未完了" />;
}

function Step({ state, title, detail, children }: { state: StepState; title: React.ReactNode; detail: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 rounded-xl border border-border/80 p-3">
      <StepIcon state={state} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-bold">{title}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
        {children}
      </div>
    </li>
  );
}

export default async function CreatorVerificationPage({ searchParams }: Props) {
  const [user, sp, settings] = await Promise.all([requirePageCreator("/creator/verification"), searchParams, getSettings()]);
  const env = getEnv();
  const payments = getServiceStatus().payments;
  // PAYMENTS_MODE=mock: nothing is paid out, so there is no bank account to register yet.
  const mockPayments = !env.demoMode && env.paymentsMock;
  const paymentsReady = env.demoMode || payments === "ok";

  let v = await getVerificationState(user.creatorId);
  let syncError: string | null = null;
  // Coming back from the hosted onboarding: pull the latest account state right away (webhooks may lag).
  if (sp.return && paymentsReady && v?.account_id) {
    try {
      await syncConnectedAccount(v.account_id);
      v = await getVerificationState(user.creatorId);
    } catch {
      syncError = "最新の状態を取得できませんでした。しばらくしてから「状態を更新」を押してください。";
    }
  }
  const [doc, profile] = await Promise.all([getIdentityState(user.id), getOwnProfile(user.id)]);

  const status = v?.status ?? "unverified";
  const usesDocument = settings.identityMethod !== "stripe";
  const usesStripeIdentity = settings.identityMethod !== "document";
  const account = v?.account_id ? stripeIdentity(v) : "unverified";
  const accountModeOk = env.demoMode || !v?.account_id || v.account_mode === stripeMode();
  const accountReady = mockPayments || (Boolean(v?.charges_enabled && v?.payouts_enabled) && accountModeOk);
  const due = Array.isArray(v?.requirements_due) ? v.requirements_due.length : 0;

  const docState: StepState = doc.state === "approved" ? "done" : doc.state === "submitted" ? "progress" : doc.state === "rejected" ? "action" : "todo";
  const accountState: StepState = accountReady ? "done" : !accountModeOk || account === "requires_action" || account === "rejected" ? "action" : account === "pending" ? "progress" : "todo";
  const ageState: StepState = v?.age_verified ? "done" : v?.identity_status === "verified" ? "action" : "todo";
  const reviewState: StepState =
    v?.creator_status === "approved" ? "done" : v?.creator_status === "pending_review" ? "progress" : v?.creator_status === "rejected" ? "action" : "todo";

  const accountDetail = mockPayments
    ? "テスト決済（開発中）のため、現在は登録不要です"
    : accountReady
    ? "登録が完了しています"
    : !accountModeOk
      ? "決済モードが切り替わったため、運営者による再設定が必要です"
      : account === "rejected"
        ? "確認できませんでした。お問い合わせください"
        : account === "requires_action"
          ? `追加の情報が必要です${due > 0 ? `（未提出 ${due}件）` : ""}`
          : account === "pending"
            ? "Stripe が確認しています"
            : usesStripeIdentity
              ? "氏名・住所・生年月日・本人確認書類・銀行口座を登録します"
              : "報酬を受け取る銀行口座などを登録します";
  const startLabel = accountReady ? "登録情報を確認・更新する" : v?.account_id ? "手続きを再開する" : env.demoMode ? "受取口座を登録する（デモ）" : "Stripe で受取口座を登録する";

  return (
    <PageContainer narrow>
      <PageTitle
        title="本人確認・受取口座"
        description="安心してご利用いただくため、すべての出品者に本人確認をお願いしています。報酬の受取口座は決済代行会社 Stripe の画面で登録します。"
        back="/creator/dashboard"
      />

      {sp.return && !syncError && (
        <p className={cn("mb-4 rounded-2xl p-3 text-sm", accountReady ? "bg-success-soft text-success" : "bg-brand-soft")}>
          {accountReady
            ? "受取口座の登録が完了しました。ありがとうございます。"
            : account === "requires_action"
              ? "追加の情報が必要です。もう一度手続きを再開してください。"
              : "手続きありがとうございます。確認には数分〜数日かかる場合があります。結果はお知らせでお届けします。"}
        </p>
      )}
      {sp.refresh && (
        <p className="mb-4 rounded-2xl bg-warning-soft p-3 text-sm text-warning">
          手続きページの有効期限が切れました。下のボタンからもう一度手続きを開始してください（入力済みの内容は保存されています）。
        </p>
      )}
      {syncError && <p className="mb-4 rounded-2xl bg-warning-soft p-3 text-sm text-warning">{syncError}</p>}

      <div className="grid gap-5">
        <Panel labelledBy="status-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="status-title" className="flex items-center gap-2 text-base font-bold">
              <ShieldCheck className="size-5 text-primary" aria-hidden />
              現在の状態
            </h2>
            <VerificationPill status={status} />
          </div>
          <ol className="mt-4 grid gap-2">
            {usesDocument && (
              <Step
                state={docState}
                title="本人確認書類の提出"
                detail={
                  doc.state === "approved" ? "確認済み" : doc.state === "submitted" ? "運営が確認しています" : doc.state === "rejected" ? "再提出が必要です" : "下のフォームから提出してください"
                }
              />
            )}
            <Step state={ageState} title="年齢確認（18歳以上）" detail={v?.age_verified ? "確認済み" : ageState === "action" ? "生年月日を確認できませんでした。お問い合わせください" : "本人確認の完了時に確認されます"} />
            <Step state={accountState} title={usesStripeIdentity ? "本人確認・受取口座の登録（Stripe）" : "報酬の受取口座の登録（Stripe）"} detail={accountDetail} />
            <Step
              state={reviewState}
              title={
                <>
                  プロフィール審査
                  {v?.creator_status && <ProfileStatusPill status={v.creator_status} />}
                </>
              }
              detail={
                v?.creator_status === "approved"
                  ? "承認されました"
                  : v?.creator_status === "pending_review"
                    ? "運営が確認しています"
                    : v?.creator_status === "rejected"
                      ? `差し戻されました${v.review_note ? `：${v.review_note}` : ""}`
                      : "プロフィールを整えて、ダッシュボードから審査を申請してください"
              }
            >
              {(v?.creator_status === "draft" || v?.creator_status === "rejected") && (
                <Link href="/creator/dashboard" className="mt-1 inline-block text-xs font-bold text-primary">
                  ダッシュボードで申請する
                </Link>
              )}
            </Step>
          </ol>
        </Panel>

        {usesDocument && (
          <IdentityPanel
            state={doc}
            dateOfBirth={profile?.date_of_birth ?? null}
            retentionDays={settings.identityImageRetentionDays}
            demo={env.demoMode}
            purpose="本人確認書類と、書類を持ったご本人の写真を提出してください。内容は運営スタッフのみが確認し、購入者には公開されません。"
          />
        )}

        <Panel labelledBy="account-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="account-title" className="flex items-center gap-2 text-base font-bold">
              <Landmark className="size-5 text-primary" aria-hidden />
              報酬の受取口座
            </h2>
            {paymentsReady && v?.account_id && <RefreshStatusButton />}
          </div>
          {mockPayments ? (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-highlight/50 bg-highlight-soft p-4 text-sm">
              <FlaskConical className="mt-0.5 size-5 shrink-0" aria-hidden />
              <p>
                <span className="block font-bold">現在は登録不要です（テスト決済）</span>
                <span className="text-muted-foreground">
                  開発中のため、通話の支払いは疑似決済で処理され、報酬の振込も行われません。本番の決済を開始する前に、ここから受取口座を登録していただきます。
                </span>
              </p>
            </div>
          ) : !paymentsReady ? (
            <div className="mt-4 flex items-start gap-3 rounded-xl bg-secondary p-4 text-sm">
              <Wrench className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              <p>
                <span className="block font-bold">運営者による決済設定が必要です</span>
                <span className="text-muted-foreground">
                  {payments === "blocked"
                    ? "本番決済が有効化されていないため、現在は受取口座を登録できません。決済代行会社の審査完了後に運営者が有効化します。"
                    : "決済サービス（Stripe）の設定が完了していないため、現在は受取口座を登録できません。準備が整うまでしばらくお待ちください。"}
                </span>
              </p>
            </div>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted-foreground">{accountDetail}。確定した報酬は、登録した銀行口座へ振り込まれます。</p>
              {account !== "rejected" && accountModeOk && (
                <div className="mt-4 grid gap-2">
                  <StartOnboardingButton label={startLabel} variant={accountReady ? "outline" : "default"} className="w-full rounded-full" />
                  {env.demoMode && (
                    <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
                      <FlaskConical className="size-3.5" aria-hidden />
                      デモモードでは実際の登録は行われません
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel labelledBy="about-title" className="bg-secondary/60 shadow-none">
          <h2 id="about-title" className="mb-3 text-sm font-bold">
            情報の取り扱いについて
          </h2>
          <ul className="grid gap-3 text-sm">
            {usesDocument && (
              <li className="flex items-start gap-3">
                <BadgeCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="font-bold">書類の画像は非公開で保管し、審査後に削除します</span>
                  <span className="block text-xs text-muted-foreground">
                    閲覧できるのは多要素認証でログインした審査担当者のみで、閲覧はすべて記録されます。審査完了から{settings.identityImageRetentionDays}日で自動的に削除されます。
                  </span>
                </span>
              </li>
            )}
            <li className="flex items-start gap-3">
              <Landmark className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="font-bold">銀行口座の情報は Stripe が管理します</span>
                <span className="block text-xs text-muted-foreground">口座番号などは当サービスには保存されず、購入者に公開されることもありません。</span>
              </span>
            </li>
          </ul>
        </Panel>
      </div>
    </PageContainer>
  );
}
