import { StatusPill } from "@/components/common/page";
import { cn } from "@/lib/utils";

type Tone = "default" | "success" | "warning" | "danger" | "info";

export const PROFILE_STATUS: Record<string, { label: string; tone: Tone; description: string }> = {
  draft: { label: "下書き", tone: "default", description: "プロフィールを整えて、審査を申請してください。" },
  pending_review: { label: "審査中", tone: "info", description: "運営がプロフィール内容を確認しています。結果はお知らせでお届けします。" },
  approved: { label: "承認済み", tone: "success", description: "プロフィール審査は完了しています。" },
  rejected: { label: "差し戻し", tone: "danger", description: "運営からのコメントを確認し、プロフィールを修正してください。" },
  suspended: { label: "停止中", tone: "danger", description: "運営により出品が停止されています。お問い合わせください。" },
  hidden: { label: "非公開", tone: "warning", description: "現在プロフィールは非公開です。" },
};

export const VERIFICATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  unverified: { label: "未確認", tone: "default" },
  pending: { label: "確認中", tone: "info" },
  verified: { label: "本人確認済み", tone: "success" },
  rejected: { label: "否認", tone: "danger" },
  requires_action: { label: "追加情報が必要", tone: "warning" },
};

export function ProfileStatusPill({ status }: { status: string }) {
  const s = PROFILE_STATUS[status] ?? { label: status, tone: "default" as const };
  return <StatusPill tone={s.tone}>{s.label}</StatusPill>;
}

export function VerificationPill({ status }: { status: string | null | undefined }) {
  const s = VERIFICATION_STATUS[status ?? "unverified"] ?? { label: status ?? "未確認", tone: "default" as const };
  return <StatusPill tone={s.tone}>{s.label}</StatusPill>;
}

export const RESERVATION_TONE: Record<string, Tone> = {
  pending: "warning",
  confirmed: "success",
  in_progress: "info",
  completed: "default",
  rejected: "default",
  expired: "default",
  cancelled_by_customer: "default",
  cancelled_by_creator: "default",
  cancelled_by_admin: "default",
  no_show_customer: "danger",
  no_show_creator: "danger",
};

export const EARNING_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "計上中", tone: "default" },
  held: { label: "確定待ち", tone: "warning" },
  available: { label: "出金可能", tone: "success" },
  processing: { label: "出金処理中", tone: "info" },
  paid: { label: "出金済み", tone: "default" },
  failed: { label: "出金失敗", tone: "danger" },
  reversed: { label: "返金により取消", tone: "danger" },
};

/** Shared card surface used across the creator area. */
export function Panel({ children, className, id, labelledBy }: { children: React.ReactNode; className?: string; id?: string; labelledBy?: string }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cn("rounded-2xl border border-border/80 bg-white p-5 shadow-card", className)}>
      {children}
    </section>
  );
}
