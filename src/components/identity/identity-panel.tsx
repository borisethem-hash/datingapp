import { BadgeCheck, CircleAlert, Clock, FlaskConical, ShieldCheck } from "lucide-react";
import { IdentityForm } from "./identity-form";
import { DOCUMENT_LABELS } from "@/domain/identity";
import { dateJa, dateTimeJa } from "@/lib/format";
import type { getIdentityState } from "@/server/services/identity";

type State = Awaited<ReturnType<typeof getIdentityState>>;

/** Current identity state of the member plus, when something has to be done, the submission form. */
export function IdentityPanel({
  state,
  dateOfBirth,
  retentionDays,
  demo,
  purpose,
}: {
  state: State;
  dateOfBirth: string | null;
  retentionDays: number;
  demo: boolean;
  purpose: string;
}) {
  return (
    <section className="rounded-2xl border border-border/80 bg-white p-5 shadow-card md:p-6" aria-labelledby="identity-title">
      <h2 id="identity-title" className="flex items-center gap-2 text-base font-bold">
        <ShieldCheck className="size-5 text-primary" aria-hidden />
        本人確認書類
      </h2>

      {state.state === "approved" && (
        <div className="mt-4 flex items-start gap-3 rounded-xl bg-success-soft p-4">
          <BadgeCheck className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
          <div className="text-sm">
            <p className="font-bold text-success">本人確認済みです</p>
            <p className="text-muted-foreground">確認日：{dateJa(state.verifiedAt)}</p>
          </div>
        </div>
      )}

      {state.state === "submitted" && (
        <div className="mt-4 flex items-start gap-3 rounded-xl bg-brand-soft p-4">
          <Clock className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
          <div className="text-sm">
            <p className="font-bold">提出された書類を確認しています</p>
            <p className="text-muted-foreground">
              {DOCUMENT_LABELS[state.documentType ?? ""] ?? ""}・{dateTimeJa(state.submittedAt)} 提出。結果はお知らせでお届けします。
            </p>
          </div>
        </div>
      )}

      {state.state === "rejected" && (
        <div role="alert" className="mt-4 flex items-start gap-3 rounded-xl bg-danger-soft p-4">
          <CircleAlert className="mt-0.5 size-6 shrink-0 text-destructive" aria-hidden />
          <div className="text-sm">
            <p className="font-bold text-destructive">書類を確認できませんでした</p>
            {state.rejectionReason && <p className="whitespace-pre-wrap">理由：{state.rejectionReason}</p>}
            <p className="text-muted-foreground">内容をご確認のうえ、もう一度ご提出ください。</p>
          </div>
        </div>
      )}

      {(state.state === "none" || state.state === "rejected") && (
        <div className="mt-4 grid gap-4">
          <p className="text-sm text-muted-foreground">{purpose}</p>
          {demo && (
            <p className="flex items-center gap-1.5 rounded-xl bg-highlight-soft p-3 text-xs">
              <FlaskConical className="size-4 shrink-0" aria-hidden />
              デモモードです。実在の本人確認書類は提出しないでください（任意の画像で動作を確認できます）。
            </p>
          )}
          <IdentityForm defaultDateOfBirth={dateOfBirth} retentionDays={retentionDays} />
        </div>
      )}
    </section>
  );
}
