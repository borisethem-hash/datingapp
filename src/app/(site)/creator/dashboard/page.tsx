import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  CalendarClock,
  CalendarDays,
  Circle,
  CircleCheck,
  Clock,
  ExternalLink,
  History,
  MessageSquareText,
  PartyPopper,
  TriangleAlert,
  UserRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, StatusPill } from "@/components/common/page";
import { PresenceToggle } from "@/components/creator/presence-toggle";
import { SubmitReviewButton } from "@/components/creator/submit-review-button";
import { PROFILE_STATUS, Panel, ProfileStatusPill, VerificationPill } from "@/components/creator/status";
import { requirePageCreator } from "@/server/auth/session";
import { MAX_CREATOR_IMAGES, getCreatorSchedules, getOwnCreatorProfile } from "@/server/services/creators";
import { getVerificationState } from "@/server/services/verification";
import { getEarningsSummary } from "@/server/services/earnings";
import { getPresence } from "@/server/services/presence";
import { missingCallService, payoutAccountReady } from "@/server/services/readiness";
import { isDemoMode, paymentsSimulated } from "@/server/env";
import { getDb } from "@/server/db";
import { listReservations, RESERVATION_STATUS_LABELS } from "@/server/services/reservations";
import { durationJa, shortDateTimeJa, yen } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "出品者ダッシュボード" };

type Props = { searchParams: Promise<{ welcome?: string }> };

export default async function CreatorDashboardPage({ searchParams }: Props) {
  const [user, sp] = await Promise.all([requirePageCreator("/creator/dashboard"), searchParams]);
  const [own, verification, summary, presence, schedules, upcoming, accountReady] = await Promise.all([
    getOwnCreatorProfile(user.creatorId),
    getVerificationState(user.creatorId),
    getEarningsSummary(user.creatorId),
    getPresence(user.creatorId),
    getCreatorSchedules(user.creatorId),
    listReservations(user.id, "creator", "upcoming"),
    getDb().then((db) => payoutAccountReady(db, user.creatorId)),
  ]);
  const p = own.profile;
  const vStatus = verification?.status ?? "unverified";
  const verified = vStatus === "verified";
  const approved = p.status === "approved";
  const missingService = missingCallService();
  const live = approved && verified && user.status === "active";
  const canGoOnline = live && !missingService && accountReady;
  const introLength = p.introduction?.length ?? 0;
  const weeklyCount = schedules.filter((s) => s.kind === "weekly").length;
  const pendingReservations = upcoming.filter((r) => r.status === "pending");
  const canSubmit = (p.status === "draft" || p.status === "rejected") && own.images.length > 0 && introLength >= 20 && own.categoryIds.length > 0;

  let blockedReason: string | undefined;
  if (user.status !== "active") blockedReason = "アカウントが利用停止中のため、受付を開始できません。";
  else if (!approved && !verified) blockedReason = "本人確認と審査の完了後に受付できます。";
  else if (!approved) blockedReason = "審査の完了後に受付できます。";
  else if (!verified) blockedReason = "本人確認の完了後に受付できます。";
  else if (missingService) blockedReason = `${missingService}が未設定のため、受付を開始できません（運営者による設定が必要です）。`;
  else if (!accountReady) blockedReason = "報酬の受取口座の登録後に受付できます。";

  const steps: { title: string; detail: string; done: boolean; inProgress?: boolean; optional?: boolean; href?: string; action?: React.ReactNode }[] = [
    {
      title: "プロフィール写真を登録する",
      detail: own.images.length > 0 ? `${own.images.length}/${MAX_CREATOR_IMAGES}枚` : "1枚以上",
      done: own.images.length > 0,
      href: "/creator/profile#images",
    },
    {
      title: "自己紹介を書く",
      detail: introLength >= 20 ? `${introLength}文字` : `20文字以上（${introLength}文字）`,
      done: introLength >= 20,
      href: "/creator/profile#profile",
    },
    {
      title: "カテゴリーを選ぶ",
      detail: own.categoryIds.length > 0 ? `${own.categoryIds.length}件` : "1つ以上",
      done: own.categoryIds.length > 0,
      href: "/creator/profile#profile",
    },
    {
      title: "本人確認を完了する",
      detail: verified ? "完了" : vStatus === "unverified" ? "本人確認書類の提出など" : vStatus === "pending" ? "確認中" : vStatus === "requires_action" ? "追加情報が必要" : "否認",
      done: verified,
      inProgress: vStatus === "pending",
      href: "/creator/verification",
    },
    {
      title: "報酬の受取口座を登録する",
      detail: paymentsSimulated() && !isDemoMode() ? "テスト決済中は不要" : accountReady ? "完了" : "Stripe の画面で登録",
      done: accountReady,
      href: "/creator/verification#account-title",
    },
    {
      title: "プロフィールの審査を申請する",
      detail: approved ? "承認済み" : p.status === "pending_review" ? "審査中" : p.status === "rejected" ? "差し戻し（要修正）" : "上の3項目の完了後に申請",
      done: approved,
      inProgress: p.status === "pending_review",
      action:
        p.status === "draft" || p.status === "rejected" ? <SubmitReviewButton disabled={!canSubmit} resubmit={p.status === "rejected"} className="rounded-full" /> : undefined,
    },
    {
      title: "予約の受付時間を設定する",
      detail: weeklyCount > 0 ? `毎週${weeklyCount}枠` : "予約を受け付ける場合",
      done: weeklyCount > 0,
      optional: true,
      href: "/creator/schedule",
    },
  ];
  const required = steps.filter((s) => !s.optional);
  const doneCount = required.filter((s) => s.done).length;

  const links = [
    { href: "/creator/profile", label: "プロフィール編集", icon: UserRound },
    { href: "/creator/schedule", label: "受付時間", icon: CalendarClock },
    { href: "/creator/reservations", label: "予約管理", icon: CalendarDays, badge: pendingReservations.length },
    { href: "/creator/calls", label: "通話履歴", icon: History },
    { href: "/creator/earnings", label: "売上", icon: Wallet },
    { href: "/creator/payouts", label: "出金", icon: Banknote },
    { href: "/creator/reviews", label: "レビュー", icon: MessageSquareText },
    { href: "/creator/verification", label: "本人確認・口座", icon: BadgeCheck },
  ];

  return (
    <PageContainer>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl md:text-2xl">ダッシュボード</h1>
        </div>
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link href={`/creators/${p.slug}`}>
            <ExternalLink aria-hidden />
            {live ? "公開ページを見る" : "プレビュー"}
          </Link>
        </Button>
      </div>

      {sp.welcome && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-brand/20 bg-brand-soft p-4">
          <PartyPopper className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <div className="text-sm">
            <p className="font-bold">出品者登録が完了しました！</p>
            <p className="mt-0.5 text-muted-foreground">下の準備を完了すると受付を開始できます。</p>
          </div>
        </div>
      )}

      {p.status === "rejected" && p.review_note && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-2xl bg-danger-soft p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
          <div>
            <p className="font-bold text-destructive">プロフィールが差し戻されました</p>
            <p className="mt-1 whitespace-pre-wrap">運営からのコメント：{p.review_note}</p>
            <Link href="/creator/profile" className="mt-2 inline-flex items-center gap-1 font-bold text-primary">
              プロフィールを修正する <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-5">
          <Panel labelledBy="presence-title">
            <h2 id="presence-title" className="mb-3 text-base font-bold">
              受付状態
            </h2>
            <PresenceToggle initial={presence} canGoOnline={canGoOnline} blockedReason={blockedReason} />
          </Panel>

          {!live || !accountReady || weeklyCount === 0 ? (
            <Panel labelledBy="checklist-title">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 id="checklist-title" className="text-base font-bold">
                  受付開始までの準備
                </h2>
                <span className="text-sm font-bold text-primary tabular">
                  {doneCount} / {required.length}
                </span>
              </div>
              <div className="mb-4 h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
                <div className="h-full rounded-full bg-brand-gradient transition-all" style={{ width: `${(doneCount / required.length) * 100}%` }} />
              </div>
              <ol className="grid gap-2">
                {steps.map((s) => (
                  <li key={s.title} className={cn("flex items-start gap-3 rounded-xl border p-3", s.done ? "border-transparent bg-success-soft/60" : "border-border/80")}>
                    {s.done ? (
                      <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-label="完了" />
                    ) : s.inProgress ? (
                      <Clock className="mt-0.5 size-5 shrink-0 text-primary" aria-label="進行中" />
                    ) : (
                      <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground/60" aria-label="未完了" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-sm font-bold", s.done && "text-muted-foreground")}>
                        {s.title}
                        {s.optional && <span className="ml-1.5 text-xs font-normal text-muted-foreground">任意</span>}
                      </p>
                      <p className="text-xs text-muted-foreground">{s.detail}</p>
                      {s.action && <div className="mt-2">{s.action}</div>}
                    </div>
                    {s.href && !s.done && (
                      <Link href={s.href} className="shrink-0 self-center text-sm font-bold text-primary" aria-label={`${s.title}へ進む`}>
                        <ArrowRight className="size-5" aria-hidden />
                      </Link>
                    )}
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}

          <Panel labelledBy="reservations-title">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="reservations-title" className="flex items-center gap-2 text-base font-bold">
                今後の予約
                {pendingReservations.length > 0 && <StatusPill tone="warning">承認待ち {pendingReservations.length}件</StatusPill>}
              </h2>
              <Link href="/creator/reservations" className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                すべて見る <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
            {upcoming.length === 0 ? (
              <p className="rounded-xl bg-secondary p-4 text-sm text-muted-foreground">
                予定されている予約はありません。
                {weeklyCount === 0 && (
                  <>
                    <Link href="/creator/schedule" className="ml-1 text-primary underline">
                      受付時間を設定
                    </Link>
                    すると、予約を受け付けられます。
                  </>
                )}
              </p>
            ) : (
              <ul className="divide-y divide-border/70">
                {[...pendingReservations, ...upcoming.filter((r) => r.status !== "pending")].slice(0, 4).map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold tabular">{shortDateTimeJa(r.start_at)}〜（{r.duration_minutes}分）</p>
                      <p className="truncate text-xs text-muted-foreground">{r.customer_nickname} さん</p>
                    </div>
                    <StatusPill tone={r.status === "pending" ? "warning" : "success"}>{RESERVATION_STATUS_LABELS[r.status] ?? r.status}</StatusPill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid min-w-0 content-start gap-5">
          <Panel labelledBy="status-title">
            <h2 id="status-title" className="mb-3 text-base font-bold">
              公開状況
            </h2>
            <dl className="grid gap-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">プロフィール審査</dt>
                <dd>
                  <ProfileStatusPill status={p.status} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">本人確認</dt>
                <dd>
                  <VerificationPill status={vStatus} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">料金</dt>
                <dd className="font-bold tabular">{p.price_per_minute.toLocaleString("ja-JP")}円/分</dd>
              </div>
            </dl>
            <p className={cn("mt-4 rounded-xl p-3 text-xs", live ? "bg-success-soft text-success" : "bg-secondary text-muted-foreground")}>
              {live ? "公開中です。" : (PROFILE_STATUS[p.status]?.description ?? "準備中です。")}
            </p>
          </Panel>

          <Panel labelledBy="earnings-title">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="earnings-title" className="text-base font-bold">
                売上
              </h2>
              <Link href="/creator/earnings" className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                詳細 <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-brand-soft p-3">
                <p className="text-xs text-muted-foreground">今日の報酬</p>
                <p className="mt-0.5 font-heading text-lg font-bold text-primary tabular">{yen(summary.today_net)}</p>
              </div>
              <div className="rounded-xl bg-brand-soft p-3">
                <p className="text-xs text-muted-foreground">今月の報酬</p>
                <p className="mt-0.5 font-heading text-lg font-bold text-primary tabular">{yen(summary.month_net)}</p>
              </div>
              <div className="rounded-xl bg-secondary p-3">
                <p className="text-xs text-muted-foreground">出金可能</p>
                <p className="mt-0.5 font-bold tabular">{yen(summary.ledger.available)}</p>
              </div>
              <div className="rounded-xl bg-secondary p-3">
                <p className="text-xs text-muted-foreground">確定待ち</p>
                <p className="mt-0.5 font-bold tabular">{yen(summary.ledger.held + summary.ledger.pending)}</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              累計 {summary.call_count.toLocaleString("ja-JP")}件・{durationJa(summary.call_seconds)}の通話
            </p>
          </Panel>

          <nav aria-label="出品者メニュー一覧" className="grid grid-cols-2 gap-2">
            {links.map(({ href, label, icon: Icon, badge }) => (
              <Link
                key={href}
                href={href}
                className="relative flex items-center gap-2 rounded-xl border border-border/80 bg-white p-3 text-sm font-medium shadow-card transition-shadow hover:shadow-lift"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-primary">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 truncate">{label}</span>
                {badge ? (
                  <span className="absolute top-1.5 right-1.5 grid min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-5 font-bold text-white tabular">
                    {badge}
                    <span className="sr-only">件の承認待ち</span>
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </PageContainer>
  );
}
