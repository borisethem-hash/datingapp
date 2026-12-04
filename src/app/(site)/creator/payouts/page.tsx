import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Banknote, CircleAlert, CircleCheck, FlaskConical, Landmark } from "lucide-react";
import { PageContainer, PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { Panel } from "@/components/creator/status";
import { PayoutDashboardButton } from "@/components/creator/payout-dashboard-button";
import { requirePageCreator } from "@/server/auth/session";
import { getEnv } from "@/server/env";
import { getEarningsSummary, listPayouts } from "@/server/services/earnings";
import { getVerificationState } from "@/server/services/verification";
import { getSettings } from "@/server/services/settings";
import { dateJa, dateTimeJa, yen } from "@/lib/format";

export const metadata: Metadata = { title: "出金" };

const PAYOUT_STATUS: Record<string, { label: string; tone: "default" | "success" | "warning" | "danger" | "info" }> = {
  processing: { label: "振込処理中", tone: "info" },
  paid: { label: "振込完了", tone: "success" },
  failed: { label: "振込失敗", tone: "danger" },
  canceled: { label: "取消", tone: "default" },
};

type Props = { searchParams: Promise<{ demo_dashboard?: string }> };

export default async function CreatorPayoutsPage({ searchParams }: Props) {
  const [user, sp] = await Promise.all([requirePageCreator("/creator/payouts"), searchParams]);
  const [summary, payouts, verification, settings] = await Promise.all([
    getEarningsSummary(user.creatorId),
    listPayouts(user.creatorId),
    getVerificationState(user.creatorId),
    getSettings(),
  ]);
  const demo = getEnv().demoMode;
  const mockPayments = !demo && getEnv().paymentsMock;
  const available = summary.ledger.available;
  const waiting = summary.ledger.pending + summary.ledger.held;
  const payoutsEnabled = Boolean(verification?.payouts_enabled);
  const hasAccount = Boolean(verification?.account_id);
  const progress = Math.max(0, Math.min(100, Math.round((available / settings.minPayoutAmount) * 100)));

  return (
    <PageContainer narrow>
      <PageTitle title="出金" description="確定した報酬は、登録した銀行口座へ自動で振り込まれます。" />

      {sp.demo_dashboard && demo && (
        <p className="mb-4 flex items-start gap-2 rounded-2xl border border-highlight/50 bg-highlight-soft p-3 text-sm">
          <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
          デモモードでは外部の口座管理画面はありません。本番環境では Stripe の管理画面が開き、口座情報や振込履歴を確認できます。
        </p>
      )}

      {mockPayments && (
        <p className="mb-4 flex items-start gap-2 rounded-2xl border border-highlight/50 bg-highlight-soft p-3 text-sm">
          <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
          開発中のテスト決済のため、報酬は記録されますが振込は行われません。受取口座の登録も現在は不要です。
        </p>
      )}

      <div className="grid gap-5">
        <Panel labelledBy="balance-title">
          <h2 id="balance-title" className="text-sm font-bold text-muted-foreground">
            出金可能額
          </h2>
          <p className="mt-1 font-heading text-3xl font-bold text-primary tabular">{yen(Math.max(0, available))}</p>
          {available < 0 && (
            <p className="mt-2 rounded-xl bg-warning-soft p-3 text-xs text-warning">
              お支払い済みの報酬に返金などが発生したため、{yen(-available)}が次回以降の報酬から差し引かれます。
            </p>
          )}
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
            <div className="h-full rounded-full bg-brand-gradient" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {available >= settings.minPayoutAmount
              ? payoutsEnabled
                ? "次回の振込処理で出金されます。"
                : "受取口座の登録が完了すると出金されます。"
              : `出金可能額が${yen(settings.minPayoutAmount)}以上になると振り込まれます（あと${yen(settings.minPayoutAmount - available)}）。`}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-secondary p-3">
              <dt className="text-xs text-muted-foreground">確定待ち</dt>
              <dd className="mt-0.5 font-bold tabular">{yen(waiting)}</dd>
              {summary.nextReleaseAt && <dd className="text-[11px] text-muted-foreground">次回確定 {dateJa(summary.nextReleaseAt)}</dd>}
            </div>
            <div className="rounded-xl bg-secondary p-3">
              <dt className="text-xs text-muted-foreground">振込処理中</dt>
              <dd className="mt-0.5 font-bold tabular">{yen(summary.ledger.processing)}</dd>
            </div>
          </dl>
        </Panel>

        <Panel labelledBy="account-title">
          <h2 id="account-title" className="mb-3 flex items-center gap-2 text-base font-bold">
            <Landmark className="size-5 text-primary" aria-hidden />
            受取口座
          </h2>
          {payoutsEnabled ? (
            <p className="flex items-center gap-2 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden />
              受取口座は登録済みです
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex flex-1 items-center gap-2 text-sm text-warning">
                <CircleAlert className="size-4 shrink-0" aria-hidden />
                {hasAccount ? "受取口座の確認が完了していません" : "受取口座が登録されていません"}
              </p>
              <Link href="/creator/verification" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
                本人確認・口座登録へ <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          )}
          {hasAccount && (
            <div className="mt-4">
              <PayoutDashboardButton />
            </div>
          )}
          <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>報酬は通話から{settings.payoutHoldDays}日後に確定し、出金可能になります（返金・チャージバックへの備え）。</li>
            <li>振込は定期的に自動で行われます。口座への着金日は金融機関によって異なります。</li>
            <li>振込に失敗した場合は、次回の振込処理で再度実行されます。口座情報をご確認ください。</li>
          </ul>
        </Panel>

        <section aria-labelledby="history-title">
          <h2 id="history-title" className="mb-3 text-lg font-bold">
            振込履歴
          </h2>
          {payouts.length === 0 ? (
            <EmptyState icon={Banknote} title="まだ振込はありません" description="報酬が確定し、最低出金額に達すると自動で振り込まれます。" />
          ) : (
            <ul className="grid gap-2">
              {payouts.map((p) => {
                const st = PAYOUT_STATUS[p.status] ?? { label: p.status, tone: "default" as const };
                return (
                  <li key={p.id} className="rounded-2xl border border-border/80 bg-white p-3 shadow-card">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone={st.tone}>{st.label}</StatusPill>
                          {p.mode !== "live" && <StatusPill>{p.mode === "demo" ? "DEMO" : "テスト"}</StatusPill>}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground tabular">
                          {dateTimeJa(p.created_at)}
                          {p.arrival_date && p.status !== "failed" ? `・着金予定 ${dateJa(p.arrival_date)}` : ""}
                        </p>
                        {p.status === "failed" && (
                          <p className="mt-1 text-xs text-destructive">振込できませんでした。受取口座の情報をご確認ください（次回の振込処理で再実行されます）。</p>
                        )}
                      </div>
                      <p className="shrink-0 font-bold tabular">{yen(p.amount)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </PageContainer>
  );
}
