"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Sparkles } from "lucide-react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormError, describedBy } from "@/components/forms/field";
import { creatorApplySchema } from "@/lib/schemas";
import { applyCreatorAction } from "./actions";

type Values = z.input<typeof creatorApplySchema>;

export function CreatorApplyForm({
  defaultDisplayName,
  defaultDateOfBirth,
  inviteToken,
  profileBaseUrl,
}: {
  defaultDisplayName: string;
  defaultDateOfBirth: string | null;
  inviteToken: string | null;
  profileBaseUrl: string;
}) {
  const [message, setMessage] = useState<string>();
  const form = useForm<Values>({
    resolver: zodResolver(creatorApplySchema),
    defaultValues: { displayName: defaultDisplayName.slice(0, 30), slug: "", dateOfBirth: defaultDateOfBirth ?? "" },
  });
  const { register, handleSubmit, formState, setError, watch } = form;
  const e = formState.errors;
  const slug = watch("slug");

  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await applyCreatorAction({ ...values, inviteToken });
    if (res && !res.ok) {
      setMessage(res.message);
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) {
        if (k === "displayName" || k === "slug" || k === "dateOfBirth" || k === "agreeCreatorTerms") setError(k, { message: v });
      }
    }
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="displayName" label="表示名" required hint="プロフィールや通話画面に表示されます（30文字以内・あとから変更できます）" error={e.displayName?.message}>
        <Input
          id="displayName"
          maxLength={30}
          autoComplete="nickname"
          aria-invalid={!!e.displayName}
          aria-describedby={describedBy("displayName", e.displayName?.message, true)}
          {...register("displayName")}
        />
      </Field>
      <Field
        id="slug"
        label="プロフィールURL"
        required
        hint={
          <>
            半角英小文字・数字・ハイフンで3〜32文字。SNSに載せる専用ページのURLになります。
            <br />
            <span className="break-all text-foreground">
              {profileBaseUrl}/creators/<strong>{slug?.trim().toLowerCase() || "your-name"}</strong>
            </span>
          </>
        }
        error={e.slug?.message}
      >
        <div className="flex items-center overflow-hidden rounded-lg border border-input bg-white focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          <span className="shrink-0 border-r border-input bg-secondary px-3 py-2.5 text-sm text-muted-foreground">/creators/</span>
          <input
            id="slug"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={32}
            placeholder="例: mii-talk"
            className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base outline-none md:text-sm"
            aria-invalid={!!e.slug}
            aria-describedby={describedBy("slug", e.slug?.message, true)}
            {...register("slug")}
          />
        </div>
      </Field>
      <Field id="dateOfBirth" label="生年月日" required hint="18歳以上の方のみ登録できます。公開されません" error={e.dateOfBirth?.message}>
        <Input
          id="dateOfBirth"
          type="date"
          autoComplete="bday"
          max={new Date().toISOString().slice(0, 10)}
          aria-invalid={!!e.dateOfBirth}
          aria-describedby={describedBy("dateOfBirth", e.dateOfBirth?.message, true)}
          {...register("dateOfBirth")}
        />
      </Field>
      <div className="grid gap-1.5 rounded-xl bg-secondary p-3 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("agreeCreatorTerms")} />
          <span>
            <Link href="/creator-terms" target="_blank" className="text-primary underline">
              出品者利用規約
            </Link>
            に同意し、禁止行為（性的なサービス・外部連絡先の交換・未成年者の利用など）を行わないことを約束します
          </span>
        </label>
        {e.agreeCreatorTerms && <p className="text-xs text-destructive">{e.agreeCreatorTerms.message}</p>}
      </div>
      <Button type="submit" size="lg" className="rounded-full" disabled={formState.isSubmitting}>
        {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
        出品者として登録する
      </Button>
      <p className="text-center text-xs text-muted-foreground">登録後、プロフィール作成・本人確認・審査を経て通話の受付を開始できます。</p>
    </form>
  );
}
