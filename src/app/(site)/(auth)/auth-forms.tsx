"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormError, describedBy } from "@/components/forms/field";
import {
  forgotSchema,
  loginSchema,
  onboardingSchema,
  registerSchema,
  resetSchema,
  type ActionResult,
} from "@/lib/schemas";
import { forgotPasswordAction, googleSignInAction, loginAction, onboardingAction, registerAction, resetPasswordAction } from "./actions";
import type { z } from "zod";

function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-11" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-md text-muted-foreground" aria-label={show ? "パスワードを隠す" : "パスワードを表示"}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RHF's setError is keyed by the form's own field union
function applyServerErrors(res: ActionResult, setError: (name: any, e: { message: string }) => void) {
  for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k, { message: v });
}

export function GoogleButton({ next }: { next?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await googleSignInAction(next);
            if (res && !res.ok) setError(res.message);
          })
        }
      >
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h5.9c-.3 1.4-1 2.5-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8.1z" />
          <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.3 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8C3.9 20.6 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.8 14.2c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V7H2.1C1.4 8.5 1 10.2 1 12s.4 3.5 1.1 5l3.7-2.8z" />
          <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2C17.5 2.1 15 1 12 1 7.7 1 3.9 3.4 2.1 7l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
        </svg>
        Googleで続ける
      </Button>
      <FormError message={error} />
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [message, setMessage] = useState<string>();
  const form = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "", next } });
  const { register, handleSubmit, formState, setError } = form;
  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await loginAction(values);
    if (res && !res.ok) {
      setMessage(res.message);
      applyServerErrors(res, setError);
    }
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="email" label="メールアドレス" error={formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!formState.errors.email} aria-describedby={describedBy("email", formState.errors.email?.message)} {...register("email")} />
      </Field>
      <Field id="password" label="パスワード" error={formState.errors.password?.message}>
        <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!formState.errors.password} {...register("password")} />
      </Field>
      <div className="text-right text-sm">
        <Link href="/forgot-password" className="text-primary hover:underline">
          パスワードをお忘れの方
        </Link>
      </div>
      <Button type="submit" size="lg" disabled={formState.isSubmitting}>
        {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        ログイン
      </Button>
    </form>
  );
}

export function RegisterForm() {
  const [message, setMessage] = useState<string>();
  const [sent, setSent] = useState(false);
  const form = useForm<z.input<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { nickname: "", email: "", password: "", dateOfBirth: "" },
  });
  const { register, handleSubmit, formState, setError } = form;
  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await registerAction(values);
    if (!res) return;
    if (!res.ok) {
      setMessage(res.message);
      applyServerErrors(res, setError);
    } else if (res.data?.needsConfirmation) setSent(true);
  });
  if (sent) {
    return (
      <div className="rounded-lg border bg-brand-soft p-5 text-center">
        <MailCheck className="mx-auto size-10 text-primary" aria-hidden />
        <p className="mt-3 font-bold">確認メールを送信しました</p>
        <p className="mt-1 text-sm text-muted-foreground">メールに記載されたリンクを開いて、登録を完了してください。</p>
      </div>
    );
  }
  const e = formState.errors;
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="nickname" label="ニックネーム" required hint="通話相手やレビューに表示されます（本名は不要です）" error={e.nickname?.message}>
        <Input id="nickname" autoComplete="nickname" maxLength={30} aria-invalid={!!e.nickname} aria-describedby={describedBy("nickname", e.nickname?.message, true)} {...register("nickname")} />
      </Field>
      <Field id="email" label="メールアドレス" required hint="相手には公開されません" error={e.email?.message}>
        <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!e.email} {...register("email")} />
      </Field>
      <Field id="password" label="パスワード" required hint="英字と数字を含む8文字以上" error={e.password?.message}>
        <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!e.password} {...register("password")} />
      </Field>
      <Field id="dateOfBirth" label="生年月日" required hint="年齢確認のために使用し、公開されません" error={e.dateOfBirth?.message}>
        <Input id="dateOfBirth" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} aria-invalid={!!e.dateOfBirth} {...register("dateOfBirth")} />
      </Field>
      <fieldset className="grid gap-2 rounded-lg bg-secondary p-3 text-sm">
        <legend className="sr-only">同意事項</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("agreeTerms")} />
          <span>
            <Link href="/terms" target="_blank" className="text-primary underline">
              利用規約
            </Link>
            に同意します
          </span>
        </label>
        {e.agreeTerms && <p className="text-xs text-destructive">{e.agreeTerms.message}</p>}
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("agreePrivacy")} />
          <span>
            <Link href="/privacy" target="_blank" className="text-primary underline">
              プライバシーポリシー
            </Link>
            に同意します
          </span>
        </label>
        {e.agreePrivacy && <p className="text-xs text-destructive">{e.agreePrivacy.message}</p>}
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("confirmAdult")} />
          <span>18歳以上です</span>
        </label>
        {e.confirmAdult && <p className="text-xs text-destructive">{e.confirmAdult.message}</p>}
      </fieldset>
      <Button type="submit" size="lg" disabled={formState.isSubmitting}>
        {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        同意して無料で登録する
      </Button>
    </form>
  );
}

export function OnboardingForm({ nickname }: { nickname: string }) {
  const [message, setMessage] = useState<string>();
  const form = useForm<z.input<typeof onboardingSchema>>({ resolver: zodResolver(onboardingSchema), defaultValues: { nickname, dateOfBirth: "" } });
  const { register, handleSubmit, formState } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (values) => {
    const res = await onboardingAction(values);
    if (res && !res.ok) setMessage(res.message);
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="nickname" label="ニックネーム" required error={e.nickname?.message}>
        <Input id="nickname" maxLength={30} {...register("nickname")} />
      </Field>
      <Field id="dateOfBirth" label="生年月日" required hint="年齢確認のために使用し、公開されません" error={e.dateOfBirth?.message}>
        <Input id="dateOfBirth" type="date" {...register("dateOfBirth")} />
      </Field>
      <fieldset className="grid gap-2 rounded-lg bg-secondary p-3 text-sm">
        <legend className="sr-only">同意事項</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("agreeTerms")} />
          <span>
            <Link href="/terms" target="_blank" className="text-primary underline">利用規約</Link>に同意します
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("agreePrivacy")} />
          <span>
            <Link href="/privacy" target="_blank" className="text-primary underline">プライバシーポリシー</Link>に同意します
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("confirmAdult")} />
          <span>18歳以上です</span>
        </label>
        {(e.agreeTerms || e.agreePrivacy || e.confirmAdult) && <p className="text-xs text-destructive">すべての項目への同意が必要です</p>}
      </fieldset>
      <Button type="submit" size="lg" disabled={formState.isSubmitting}>
        同意して利用を開始する
      </Button>
    </form>
  );
}

export function ForgotForm() {
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState<string>();
  const form = useForm<z.input<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema), defaultValues: { email: "" } });
  const onSubmit = form.handleSubmit(async (values) => {
    const res = await forgotPasswordAction(values);
    if (res.ok) setDone(true);
    else setMessage(res.message);
  });
  if (done) {
    return (
      <div className="rounded-lg border bg-brand-soft p-5 text-sm">
        入力されたメールアドレスが登録されている場合、パスワード再設定用のメールを送信しました。メールが届かない場合は迷惑メールフォルダもご確認ください。
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="email" label="登録済みのメールアドレス" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
      </Field>
      <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
        再設定メールを送信
      </Button>
    </form>
  );
}

export function ResetForm({ token }: { token?: string }) {
  const [message, setMessage] = useState<string>();
  const form = useForm<z.input<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { password: "", confirm: "", token } });
  const e = form.formState.errors;
  const onSubmit = form.handleSubmit(async (values) => {
    const res = await resetPasswordAction(values);
    if (res && !res.ok) setMessage(res.message);
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="password" label="新しいパスワード" hint="英字と数字を含む8文字以上" error={e.password?.message}>
        <PasswordInput id="password" autoComplete="new-password" {...form.register("password")} />
      </Field>
      <Field id="confirm" label="新しいパスワード（確認）" error={e.confirm?.message}>
        <PasswordInput id="confirm" autoComplete="new-password" {...form.register("confirm")} />
      </Field>
      <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
        パスワードを変更する
      </Button>
    </form>
  );
}
