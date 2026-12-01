"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check, Copy, Loader2, MailPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormError, describedBy } from "@/components/forms/field";
import { ConfirmAction, ReasonDialog } from "@/components/admin/dialogs";
import { inviteCreatorAction, reviewCreatorAction, revokeInvitationAction } from "./actions";

export function ReviewButtons({ creatorId, displayName, identityVerified }: { creatorId: string; displayName: string; identityVerified: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmAction
        trigger={
          <Button size="sm">
            <Check aria-hidden />
            承認
          </Button>
        }
        title={`${displayName} さんのプロフィールを承認しますか？`}
        description={
          identityVerified
            ? "承認すると、出品者は通話の受付を開始できるようになります。"
            : "本人確認がまだ完了していません。承認しても、本人確認が完了するまでプロフィールは公開されません。"
        }
        confirmLabel="承認する"
        success="プロフィールを承認しました"
        action={() => reviewCreatorAction({ creatorId, decision: "approved" })}
      />
      <ReasonDialog
        trigger={
          <Button size="sm" variant="destructive">
            <X aria-hidden />
            否認
          </Button>
        }
        title={`${displayName} さんのプロフィールを否認`}
        description="理由は出品者に通知されます。修正すべき点を具体的に記載してください。"
        label="否認理由"
        placeholder="例: プロフィール画像に連絡先が含まれているため、差し替えをお願いします。"
        submitLabel="否認する"
        destructive
        success="プロフィールを否認しました"
        action={(note) => reviewCreatorAction({ creatorId, decision: "rejected", note })}
      />
    </div>
  );
}

export function RevokeInvitationButton({ id, email }: { id: string; email: string }) {
  return (
    <ConfirmAction
      trigger={
        <Button size="sm" variant="outline">
          <X aria-hidden />
          取り消す
        </Button>
      }
      title="この招待を取り消しますか？"
      description={`${email} 宛ての招待リンクは使用できなくなります。`}
      confirmLabel="取り消す"
      destructive
      success="招待を取り消しました"
      action={() => revokeInvitationAction(id)}
    />
  );
}

const inviteSchema = z.object({ email: z.email("メールアドレスの形式が正しくありません").max(254) });

export function InviteForm({ emailReady }: { emailReady: boolean }) {
  const [link, setLink] = useState<string | null>(null);
  const [message, setMessage] = useState<string>();
  const [copied, setCopied] = useState(false);
  const form = useForm<z.input<typeof inviteSchema>>({ resolver: zodResolver(inviteSchema), defaultValues: { email: "" } });
  const { register, handleSubmit, formState, reset } = form;

  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    setLink(null);
    const res = await inviteCreatorAction(values);
    if (!res.ok) {
      setMessage(res.message);
      return;
    }
    setLink(res.data?.link ?? null);
    reset({ email: "" });
  });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* manual copy */
    }
  };

  return (
    <div className="grid gap-4">
      <form onSubmit={onSubmit} className="flex flex-wrap items-start gap-3" noValidate>
        <Field id="invite-email" label="招待するメールアドレス" error={formState.errors.email?.message} className="min-w-64 flex-1">
          <Input
            id="invite-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            aria-invalid={!!formState.errors.email}
            aria-describedby={describedBy("invite-email", formState.errors.email?.message)}
            {...register("email")}
          />
        </Field>
        <Button type="submit" className="mt-7" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : <MailPlus aria-hidden />}
          招待リンクを発行
        </Button>
      </form>
      <FormError message={message} />
      {link && (
        <div className="grid gap-2 rounded-xl border border-success/30 bg-success-soft p-4 text-sm" role="status">
          <p className="font-bold text-success">招待リンクを発行しました（有効期限14日）</p>
          <p className="text-muted-foreground">
            {emailReady ? "招待メールを送信しました。" : "メール送信が設定されていないため、メールは送信されていません。"}
            このリンクは今回のみ表示されます。必要に応じて安全な方法で直接お伝えください。
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 rounded-lg border border-border bg-white px-3 py-2 font-mono text-xs break-all">{link}</code>
            <Button type="button" variant="outline" size="icon" onClick={() => void copy()} aria-label="リンクをコピー">
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
