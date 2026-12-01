"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, Eye, EyeOff, Loader2, MailCheck, X } from "lucide-react";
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
import {
  forgotPasswordAction,
  googleSignInAction,
  loginAction,
  onboardingAction,
  registerAction,
  resendConfirmationAction,
  resetPasswordAction,
} from "./actions";
import { ACCEPTED_IMAGE_TYPES, prepareImage } from "@/lib/client-image";
import type { z } from "zod";

/** "Didn't get the e-mail?" helper with a cooldown so it can't be hammered. */
function ResendConfirmation({ email, className }: { email: string; className?: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<{ ok: boolean; text: string }>();
  const [cooldown, setCooldown] = useState(false);
  return (
    <div className={className}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="rounded-full bg-white"
        disabled={pending || cooldown || !email}
        onClick={() =>
          start(async () => {
            const res = await resendConfirmationAction({ email });
            setState(res.ok ? { ok: true, text: "確認メールを再送しました。受信トレイと迷惑メールフォルダをご確認ください" } : { ok: false, text: res.message ?? "再送できませんでした" });
            if (res.ok) {
              setCooldown(true);
              setTimeout(() => setCooldown(false), 60_000);
            }
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <MailCheck aria-hidden />}
        確認メールを再送する
      </Button>
      {state && (
        <p role="status" className={state.ok ? "mt-2 text-xs text-success" : "mt-2 text-xs text-destructive"}>
          {state.text}
        </p>
      )}
    </div>
  );
}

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
        className="rounded-full bg-white"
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

export function LoginForm({ next, defaultEmail }: { next?: string; defaultEmail?: string }) {
  const [message, setMessage] = useState<string>();
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string>();
  const form = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: defaultEmail ?? "", password: "", next } });
  const { register, handleSubmit, formState, setError } = form;
  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    setUnconfirmedEmail(undefined);
    const res = await loginAction(values);
    if (res && !res.ok) {
      setMessage(res.message);
      if (res.data?.unconfirmed) setUnconfirmedEmail(values.email);
      applyServerErrors(res, setError);
    }
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      {unconfirmedEmail && <ResendConfirmation email={unconfirmedEmail} className="-mt-2" />}
      <Field id="email" label="メールアドレス" error={formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!formState.errors.email} aria-describedby={describedBy("email", formState.errors.email?.message)} {...register("email")} />
      </Field>
      <Field id="password" label="パスワード" error={formState.errors.password?.message}>
        {/* Right after sign-up the address is pre-filled, so start in the password field. */}
        <PasswordInput id="password" autoComplete="current-password" autoFocus={!!defaultEmail} aria-invalid={!!formState.errors.password} {...register("password")} />
      </Field>
      <div className="text-right text-sm">
        <Link href="/forgot-password" className="text-primary hover:underline">
          パスワードをお忘れの方
        </Link>
      </div>
      <Button type="submit" size="lg" className="rounded-full" disabled={formState.isSubmitting}>
        {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        ログイン
      </Button>
    </form>
  );
}

/** Server Actions accept ~1 MB; a 512px JPEG from prepareImage() is far below this. */
const MAX_SIGNUP_AVATAR_BYTES = 900 * 1024;

type PickedImage = { blob: Blob; previewUrl: string };

/** Optional profile photo on the sign-up form: square crop + resize in the browser, instant preview. */
function AvatarPicker({
  value,
  onChange,
  error,
  onError,
  disabled,
}: {
  value: PickedImage | null;
  onChange: (v: PickedImage | null) => void;
  error?: string;
  onError: (message: string | undefined) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      if (value) URL.revokeObjectURL(value.previewUrl);
    },
    [value],
  );
  const pick = async (file: File | undefined) => {
    if (!file) return;
    onError(undefined);
    setBusy(true);
    try {
      const prepared = await prepareImage(file, { maxSize: 512, square: true });
      if (prepared.blob.size > MAX_SIGNUP_AVATAR_BYTES) {
        URL.revokeObjectURL(prepared.previewUrl);
        onError("この画像は使用できません。JPEG・PNG 形式の画像をお試しください");
        return;
      }
      onChange(prepared);
    } catch (e) {
      onError(e instanceof Error ? e.message : "画像を読み込めませんでした");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || busy}
          aria-label={value ? "アイコン画像を変更" : "アイコン画像を選択"}
          aria-describedby={error ? "avatar-error" : undefined}
          className="ring-gradient grid size-24 place-items-center overflow-hidden rounded-full bg-brand-soft text-primary transition hover:opacity-90 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="size-6 animate-spin" aria-hidden />
          ) : value ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
            <img src={value.previewUrl} alt="" className="size-full object-cover" />
          ) : (
            <Camera className="size-7" aria-hidden />
          )}
        </button>
        {value && !busy && (
          <button
            type="button"
            onClick={() => onChange(null)}
            disabled={disabled}
            aria-label="アイコン画像を取り消す"
            className="absolute -top-1 -right-1 grid size-7 place-items-center rounded-full border bg-white text-muted-foreground shadow-sm hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <span className="text-xs text-muted-foreground">アイコン（任意）</span>
      {error && (
        <p id="avatar-error" role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        name="avatar"
        accept={ACCEPTED_IMAGE_TYPES}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => pick(e.target.files?.[0])}
      />
    </div>
  );
}

export function RegisterForm({ next }: { next?: string }) {
  const [message, setMessage] = useState<string>();
  const [sent, setSent] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<PickedImage | null>(null);
  const [avatarError, setAvatarError] = useState<string>();
  const form = useForm<z.input<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { nickname: "", email: "", password: "", passwordConfirm: "", dateOfBirth: "", next },
  });
  const { register, handleSubmit, formState, setError } = form;
  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await registerAction({ ...values, avatar: avatar?.blob });
    if (!res) return;
    if (!res.ok) {
      setMessage(res.message);
      if (res.fieldErrors?.avatar) setAvatarError(res.fieldErrors.avatar);
      applyServerErrors(res, setError);
    } else if (res.data?.needsConfirmation) setSent(res.data.email);
  });
  if (sent) {
    return (
      <div className="rounded-2xl border border-brand/20 bg-brand-soft p-6 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-gradient text-white shadow-sm">
          <MailCheck className="size-7" aria-hidden />
        </span>
        <p className="mt-4 font-heading text-lg font-bold">確認メールを送信しました</p>
        <p className="mt-1 text-sm break-all text-muted-foreground">
          <span className="font-medium text-foreground">{sent}</span> 宛てに届いたメールのリンクを開いて、登録を完了してください。
        </p>
        <ul className="mt-4 space-y-1 rounded-xl bg-white/70 p-3 text-left text-xs text-muted-foreground">
          <li>・リンクは登録したときと同じブラウザで開くと、そのままログインできます。</li>
          <li>・数分たっても届かない場合は、迷惑メールフォルダもご確認ください。</li>
        </ul>
        <ResendConfirmation email={sent} className="mt-4" />
      </div>
    );
  }
  const e = formState.errors;
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <AvatarPicker value={avatar} onChange={setAvatar} error={avatarError} onError={setAvatarError} disabled={formState.isSubmitting} />
      <Field id="nickname" label="ニックネーム" required error={e.nickname?.message}>
        <Input id="nickname" autoComplete="nickname" maxLength={30} aria-invalid={!!e.nickname} {...register("nickname")} />
      </Field>
      <Field id="email" label="メールアドレス" required error={e.email?.message}>
        <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!e.email} {...register("email")} />
      </Field>
      <Field id="password" label="パスワード" required hint="英字と数字を含む8文字以上" error={e.password?.message}>
        <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!e.password} aria-describedby={describedBy("password", e.password?.message, true)} {...register("password")} />
      </Field>
      <Field id="passwordConfirm" label="パスワード（確認）" required error={e.passwordConfirm?.message}>
        <PasswordInput id="passwordConfirm" autoComplete="new-password" aria-invalid={!!e.passwordConfirm} {...register("passwordConfirm")} />
      </Field>
      <Field id="dateOfBirth" label="生年月日" required hint="公開されません" error={e.dateOfBirth?.message}>
        <Input id="dateOfBirth" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} aria-invalid={!!e.dateOfBirth} {...register("dateOfBirth")} />
      </Field>
      <fieldset className="grid gap-2 rounded-xl bg-secondary p-3.5 text-sm">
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
      <Button type="submit" size="lg" className="rounded-full" disabled={formState.isSubmitting}>
        {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        同意して無料で登録する
      </Button>
    </form>
  );
}

export function OnboardingForm({ nickname, next }: { nickname: string; next?: string }) {
  const [message, setMessage] = useState<string>();
  const form = useForm<z.input<typeof onboardingSchema>>({ resolver: zodResolver(onboardingSchema), defaultValues: { nickname, dateOfBirth: "" } });
  const { register, handleSubmit, formState } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (values) => {
    const res = await onboardingAction({ ...values, next });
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
      <fieldset className="grid gap-2 rounded-xl bg-secondary p-3.5 text-sm">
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
      <Button type="submit" size="lg" className="rounded-full" disabled={formState.isSubmitting}>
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
      <div className="rounded-2xl border border-brand/20 bg-brand-soft p-5 text-sm">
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
      <Button type="submit" size="lg" className="rounded-full" disabled={form.formState.isSubmitting}>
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
      <Button type="submit" size="lg" className="rounded-full" disabled={form.formState.isSubmitting}>
        パスワードを変更する
      </Button>
    </form>
  );
}
