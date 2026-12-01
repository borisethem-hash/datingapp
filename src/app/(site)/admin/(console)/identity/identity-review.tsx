"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, ShieldOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormError } from "@/components/forms/field";
import { ReasonDialog } from "@/components/admin/dialogs";
import { useServerAction } from "@/components/admin/use-server-action";
import { reviewIdentityAction, revokeIdentityAction } from "./actions";

const CHECKS = [
  "書類の種類・有効期限に問題がない",
  "書類の氏名が申請内容と一致している",
  "書類の顔写真と本人の顔写真が同一人物である",
  "画像の加工・改ざんの形跡がない",
];

export function IdentityReviewForm({ id, nickname, dateOfBirth }: { id: string; nickname: string; dateOfBirth: string }) {
  const router = useRouter();
  const [checked, setChecked] = useState<boolean[]>(CHECKS.map(() => false));
  const [dob, setDob] = useState(dateOfBirth);
  const { run, pending, error, fieldErrors } = useServerAction(reviewIdentityAction, {
    success: "本人確認を承認しました",
    onSuccess: () => router.push("/admin/identity"),
  });
  const ready = checked.every(Boolean) && dob !== "";
  return (
    <div className="grid gap-4">
      <form
        className="grid gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void run({ id, decision: "approved", dateOfBirth: dob });
        }}
      >
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-bold">確認項目</legend>
          {CHECKS.map((label, i) => (
            <label key={label} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={checked[i]}
                onChange={(e) => setChecked((c) => c.map((v, n) => (n === i ? e.target.checked : v)))}
                className="mt-1 size-4 accent-[var(--primary)]"
              />
              {label}
            </label>
          ))}
        </fieldset>
        <Field id="review-dob" label="書類に記載された生年月日" required hint="申請と異なる場合は書類の記載に合わせて修正してください" error={fieldErrors.dateOfBirth}>
          <Input id="review-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} aria-invalid={!!fieldErrors.dateOfBirth} />
        </Field>
        <FormError message={error} />
        <Button type="submit" disabled={pending || !ready}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
          本人確認を承認する
        </Button>
      </form>
      <ReasonDialog
        trigger={
          <Button variant="destructive">
            <X aria-hidden />
            否認する
          </Button>
        }
        title={`${nickname} さんの本人確認を否認`}
        description="理由は会員に通知されます。再提出できるように、修正すべき点を具体的に記載してください。"
        label="否認理由"
        placeholder="例: 書類の文字がぼやけて読み取れないため、明るい場所で撮影し直してください。"
        maxLength={500}
        submitLabel="否認する"
        destructive
        success="本人確認を否認しました"
        action={async (reason) => {
          const res = await reviewIdentityAction({ id, decision: "rejected", reason });
          if (res.ok) router.push("/admin/identity");
          return res;
        }}
      />
    </div>
  );
}

export function RevokeIdentityButton({ userId, nickname }: { userId: string; nickname: string }) {
  return (
    <ReasonDialog
      trigger={
        <Button size="sm" variant="outline">
          <ShieldOff aria-hidden />
          本人確認を取り消す
        </Button>
      }
      title={`${nickname} さんの本人確認を取り消す`}
      description="取り消すと「本人確認済み」の表示が外れ、出品者の場合は通話の受付ができなくなります。理由は会員に通知されます。"
      label="取り消しの理由"
      maxLength={500}
      submitLabel="取り消す"
      destructive
      success="本人確認を取り消しました"
      action={(reason) => revokeIdentityAction({ userId, reason })}
    />
  );
}
