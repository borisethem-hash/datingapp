"use client";

import { useState } from "react";
import { Gavel, Loader2, ShieldMinus, ShieldPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/common/native-select";
import { Field, FormError } from "@/components/forms/field";
import { ConfirmAction } from "@/components/admin/dialogs";
import { useServerAction } from "@/components/admin/use-server-action";
import { ROLE_LABELS } from "@/components/admin/labels";
import type { ModerationAction } from "@/server/services/reports";
import { moderateUserAction, setRoleAction } from "./actions";

export function RoleControls({ userId, roles, isSelf }: { userId: string; roles: string[]; isSelf: boolean }) {
  return (
    <div className="grid gap-2">
      {(["moderator", "admin"] as const).map((role) => {
        const has = roles.includes(role);
        const label = ROLE_LABELS[role];
        return (
          <div key={role} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 px-3 py-2">
            <div className="text-sm">
              <span className="font-bold">{label}</span>
              <span className="ml-2 text-xs text-muted-foreground">{has ? "付与済み" : "なし"}</span>
            </div>
            {has ? (
              <ConfirmAction
                trigger={
                  <Button size="sm" variant="destructive" disabled={isSelf} title={isSelf ? "自分自身の権限は削除できません" : undefined}>
                    <ShieldMinus aria-hidden />
                    削除
                  </Button>
                }
                title={`${label}権限を削除しますか？`}
                description="削除すると、このユーザーは直ちに該当する管理機能を利用できなくなります。"
                confirmLabel="削除する"
                destructive
                success={`${label}権限を削除しました`}
                action={() => setRoleAction({ userId, role, grant: false })}
              />
            ) : (
              <ConfirmAction
                trigger={
                  <Button size="sm" variant="outline">
                    <ShieldPlus aria-hidden />
                    付与
                  </Button>
                }
                title={`${label}権限を付与しますか？`}
                description={
                  role === "admin"
                    ? "管理者は決済・返金・設定変更を含むすべての管理機能を利用できます。信頼できる運営メンバーにのみ付与してください。"
                    : "モデレーターは通報対応・プロフィール審査・利用停止などの運用機能を利用できます。"
                }
                confirmLabel="付与する"
                success={`${label}権限を付与しました`}
                action={() => setRoleAction({ userId, role, grant: true })}
              />
            )}
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">付与されたユーザーは、初回アクセス時に認証アプリ（多要素認証）の登録が必要です。</p>
    </div>
  );
}

export function ModerationForm({
  userId,
  labels,
  allowed,
  reportId,
  onDone,
}: {
  userId: string;
  labels: Record<ModerationAction, string>;
  allowed: ModerationAction[];
  reportId?: string | null;
  onDone?: () => void;
}) {
  const [selected, setAction] = useState<ModerationAction>(allowed[0] ?? "warning");
  // The allowed set changes after an action (e.g. suspend → restore); fall back to the first option.
  const action: ModerationAction = allowed.includes(selected) ? selected : (allowed[0] ?? "warning");
  const [reason, setReason] = useState("");
  const [days, setDays] = useState("7");
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const { run, pending, error, fieldErrors } = useServerAction(moderateUserAction, {
    success: `${labels[action]}を実行しました`,
    onSuccess: () => {
      setReason("");
      onDone?.();
    },
  });
  const errors = { ...fieldErrors, ...localErrors };
  const severe = action === "ban" || action === "suspend";

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const errs: Record<string, string> = {};
        if (!reason.trim()) errs.reason = "理由を入力してください";
        const d = Number(days);
        if (action === "suspend" && (!Number.isInteger(d) || d < 1 || d > 365)) errs.days = "1〜365日の範囲で入力してください";
        setLocalErrors(errs);
        if (Object.keys(errs).length) return;
        if (action === "ban" && !window.confirm("永久停止を実行します。よろしいですか？")) return;
        void run({ userId, action, reason: reason.trim(), days: action === "suspend" ? d : null, reportId: reportId ?? null });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Field id={`mod-action-${userId}`} label="措置">
          <NativeSelect id={`mod-action-${userId}`} value={action} onChange={(e) => setAction(e.target.value as ModerationAction)}>
            {allowed.map((a) => (
              <option key={a} value={a}>
                {labels[a]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {action === "suspend" && (
          <Field id={`mod-days-${userId}`} label="停止日数" error={errors.days}>
            <Input
              id={`mod-days-${userId}`}
              type="number"
              min={1}
              max={365}
              inputMode="numeric"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-28"
              aria-invalid={!!errors.days}
            />
          </Field>
        )}
      </div>
      <Field id={`mod-reason-${userId}`} label="理由" required hint="対象ユーザーに通知されます" error={errors.reason}>
        <Textarea
          id={`mod-reason-${userId}`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={1000}
          rows={3}
          aria-invalid={!!errors.reason}
        />
      </Field>
      {severe && (
        <p className="rounded-lg bg-warning-soft p-3 text-xs text-warning">
          停止すると、進行中の通話は終了し、今後の予約は運営によりキャンセルされます。
        </p>
      )}
      <FormError message={error} />
      <Button type="submit" variant={severe ? "destructive" : "default"} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Gavel aria-hidden />}
        {labels[action]}を実行
      </Button>
    </form>
  );
}

export function ModerationDialog({
  userId,
  nickname,
  labels,
  allowed,
  reportId,
  trigger,
}: {
  userId: string;
  nickname: string;
  labels: Record<ModerationAction, string>;
  allowed: ModerationAction[];
  reportId?: string | null;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{nickname} さんへの措置</DialogTitle>
          <DialogDescription>{reportId ? "実行すると、この通報は「解決済み」になります。" : "措置の内容は監査ログに記録されます。"}</DialogDescription>
        </DialogHeader>
        <ModerationForm userId={userId} labels={labels} allowed={allowed} reportId={reportId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
