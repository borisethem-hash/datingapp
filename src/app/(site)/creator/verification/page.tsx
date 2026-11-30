import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Circle, CircleAlert, CircleCheck, Clock, FlaskConical, Landmark, ShieldCheck, Wrench } from "lucide-react";
import { PageContainer, PageTitle } from "@/components/common/page";
import { Panel, ProfileStatusPill, VerificationPill } from "@/components/creator/status";
import { RefreshStatusButton, StartOnboardingButton } from "@/components/creator/verification-actions";
import { requirePageCreator } from "@/server/auth/session";
import { getEnv, getServiceStatus } from "@/server/env";
import { getVerificationState, syncConnectedAccount } from "@/server/services/verification";
import { dateJa } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "本人確認" };

type Props = { searchParams: Promise<{ return?: string; refresh?: string }> };

type StepState = "done" | "progress" | "action" | "todo";

function StepIcon({ state }: { state: StepState }) {
  if (state === "done") return <CircleCheck className="size-5 shrink-0 text-success" aria-label="完了" />;
  if (state === "progress") return <Clock className="size-5 shrink-0 text-primary" aria-label="確認中" />;
  if (state === "action") return <CircleAlert className="size-5 shrink-0 text-warning" aria-label="対応が必要" />;
  return <Circle className="size-5 shrink-0 text-muted-foreground/60" aria-label="未完了" />;
}

export default async function CreatorVerificationPage({ searchParams }: Props) {
  const [user, sp] = await Promise.all([requirePageCreator("/creator/verification"), searchParams]);
  const env = getEnv();
  const payments = getServiceStatus().payments;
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

  const status = v?.status ?? "unverified";
  const identity = v?.identity_status ?? "unverified";
  const due = Array.isArray(v?.requirements_due) ? v.requirements_due.length : 0;
  const hasAccount = Boolean(v?.account_id);

  const identityState: StepState =
    identity === "verified" ? "done" : identity === "pending" ? "progress" : identity === "requires_action" || identity === "rejected" ? "action" : "todo";
  const ageState: StepState = v?.age_verified ? "done" : identity === "verified" ? "action" : "todo";
  const reviewState: StepState =
    v?.creator_status === "approved" ? "done" : v?.creator_status === "pending_review" ? "progress" : v?.creator_status === "rejected" ? "action" : "todo";

  const startLabel =
    status === "verified" ? "登録情報を確認・更新する" : hasAccount ? "手続きを再開する" : env.demoMode ? "本人確認を開始する（デモ）" : "Stripeで本人確認を開始する";

  return (
    <PageContainer narrow>
      <PageTitle
        title="本人確認・受取口座"
        description="安心してご利用いただくため、すべての出品者に本人確認をお願いしています。手続きは決済代行会社 Stripe の画面で行います。"
        back="/creator/dashboard"
      />

      {sp.return && !syncError && (
        <p className={cn("mb-4 rounded-2xl p-3 text-sm", status === "verified" ? "bg-success-soft text-success" : "bg-brand-soft")}>
          {status === "verified"
            ? "本人確認が完了しました。ありがとうございます。"
            : identity === "requires_action"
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

      {!paymentsReady ? (
        <Panel className="text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <Wrench className="size-7" aria-hidden />
          </span>
          <h2 className="mt-3 text-lg font-bold">運営者による決済設定が必要です</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {payments === "blocked"
              ? "本番決済が有効化されていないため、現在は本人確認を開始できません。決済代行会社の審査完了後に運営者が有効化します。"
              : "決済サービス（Stripe）の設定が完了していないため、現在は本人確認を開始できません。準備が整うまでしばらくお待ちください。"}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">その間に、プロフィールや受付時間の準備を進めておくことができます。</p>
          <Link href="/creator/profile" className="mt-4 inline-block text-sm font-bold text-primary">
            プロフィールを編集する
          </Link>
        </Panel>
      ) : (
        <div className="grid gap-5">
          <Panel labelledBy="status-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="status-title" className="flex items-center gap-2 text-base font-bold">
                <ShieldCheck className="size-5 text-primary" aria-hidden />
                現在の状態
              </h2>
              <div className="flex items-center gap-2">
                <VerificationPill status={status} />
                {hasAccount && <RefreshStatusButton />}
              </div>
            </div>

            <ol className="mt-4 grid gap-2">
              <li className="flex items-start gap-3 rounded-xl border border-border/80 p-3">
                <StepIcon state={identityState} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">本人確認・受取口座の登録（Stripe）</p>
                  <p className="text-xs text-muted-foreground">
                    {identity === "verified"
                      ? `完了${v?.verified_at ? `（${dateJa(v.verified_at)}）` : ""}`
                      : identity === "pending"
                        ? "Stripeで確認中です"
                        : identity === "requires_action"
                          ? `追加の情報が必要です${due > 0 ? `（未提出 ${due}件）` : ""}`
                          : identity === "rejected"
                            ? "確認できませんでした。お問い合わせください"
                            : "氏名・住所・生年月日・本人確認書類・銀行口座を登録します"}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl border border-border/80 p-3">
                <StepIcon state={ageState} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">年齢確認（18歳以上）</p>
                  <p className="text-xs text-muted-foreground">
                    {v?.age_verified
                      ? "確認済み"
                      : identity === "verified"
                        ? "登録された生年月日では確認できませんでした。お問い合わせください"
                        : "本人確認の完了時に自動で確認されます"}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl border border-border/80 p-3">
                <StepIcon state={reviewState} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                    プロフィール審査
                    {v?.creator_status && <ProfileStatusPill status={v.creator_status} />}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {v?.creator_status === "approved"
                      ? "承認されました"
                      : v?.creator_status === "pending_review"
                        ? "運営が確認しています"
                        : v?.creator_status === "rejected"
                          ? `差し戻されました${v.review_note ? `：${v.review_note}` : ""}`
                          : "プロフィールを整えて、ダッシュボードから審査を申請してください"}
                  </p>
                  {(v?.creator_status === "draft" || v?.creator_status === "rejected") && (
                    <Link href="/creator/dashboard" className="mt-1 inline-block text-xs font-bold text-primary">
                      ダッシュボードで申請する
                    </Link>
                  )}
                </div>
              </li>
            </ol>

            {v?.rejection_reason && (
              <p className="mt-3 rounded-xl bg-danger-soft p-3 text-xs text-destructive">理由：{v.rejection_reason}</p>
            )}

            {identity !== "rejected" && (
              <div className="mt-5 grid gap-2">
                <StartOnboardingButton label={startLabel} variant={status === "verified" ? "outline" : "default"} className="w-full rounded-full" />
                {env.demoMode && (
                  <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
                    <FlaskConical className="size-3.5" aria-hidden />
                    デモモードでは実際の本人確認は行われません
                  </p>
                )}
              </div>
            )}
          </Panel>

          <Panel labelledBy="about-title" className="bg-secondary/60 shadow-none">
            <h2 id="about-title" className="mb-3 text-sm font-bold">
              本人確認について
            </h2>
            <ul className="grid gap-3 text-sm">
              <li className="flex items-start gap-3">
                <BadgeCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="font-bold">Stripeが本人確認を行います</span>
                  <span className="block text-xs text-muted-foreground">本人確認書類や口座情報はStripeが安全に管理し、当サービスには保存されません。購入者に公開されることもありません。</span>
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Landmark className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="font-bold">報酬の受取口座も同時に登録</span>
                  <span className="block text-xs text-muted-foreground">確定した報酬は、登録した銀行口座へ振り込まれます。</span>
                </span>
              </li>
            </ul>
          </Panel>
        </div>
      )}
    </PageContainer>
  );
}
