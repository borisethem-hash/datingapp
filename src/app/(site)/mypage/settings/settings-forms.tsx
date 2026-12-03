"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2, ShieldOff, UserX } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Field, FormError, describedBy } from "@/components/forms/field";
import { UserAvatar } from "@/components/common/user-avatar";
import { api, errorMessage } from "@/lib/api-client";
import { profileSchema, type ActionResult } from "@/lib/schemas";
import { changeEmailAction, changePasswordAction, deleteAccountAction, submitAppealAction, updateProfileAction } from "./actions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RHF's setError is keyed by the form's own field union
function applyServerErrors(res: ActionResult, setError: (name: any, e: { message: string }) => void) {
  for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k, { message: v });
}

const profileFormSchema = profileSchema.extend({ bio: z.string().max(500, "500文字以内で入力してください") });

export function ProfileForm({ nickname, bio }: { nickname: string; bio: string | null }) {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  const form = useForm<z.input<typeof profileFormSchema>>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { nickname, bio: bio ?? "" },
  });
  const { register, handleSubmit, formState, setError, watch, reset } = form;
  const e = formState.errors;
  const bioLength = watch("bio")?.length ?? 0;
  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await updateProfileAction(values);
    if (!res.ok) {
      setMessage(res.message);
      applyServerErrors(res, setError);
      return;
    }
    toast.success("プロフィールを保存しました");
    reset(values);
    router.refresh();
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="nickname" label="ニックネーム" required hint="通話相手やレビューに表示されます（本名は不要です）" error={e.nickname?.message}>
        <Input id="nickname" maxLength={30} autoComplete="nickname" aria-invalid={!!e.nickname} aria-describedby={describedBy("nickname", e.nickname?.message, true)} {...register("nickname")} />
      </Field>
      <Field
        id="bio"
        label="自己紹介"
        hint={<span className="tabular">{bioLength} / 500文字 ・ 話したいことや趣味など。連絡先は書かないでください</span>}
        error={e.bio?.message}
      >
        <Textarea id="bio" rows={4} maxLength={500} aria-invalid={!!e.bio} aria-describedby={describedBy("bio", e.bio?.message, true)} {...register("bio")} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" className="rounded-full px-6" disabled={formState.isSubmitting || !formState.isDirty}>
          {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          保存する
        </Button>
      </div>
    </form>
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

const passwordFormSchema = z
  .object({
    current: z.string().min(1, "現在のパスワードを入力してください"),
    password: z
      .string()
      .min(8, "パスワードは8文字以上で入力してください")
      .max(72, "パスワードは72文字以内で入力してください")
      .regex(/[A-Za-z]/, "英字を1文字以上含めてください")
      .regex(/[0-9]/, "数字を1文字以上含めてください"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "パスワードが一致しません" });

export function PasswordForm() {
  const [message, setMessage] = useState<string>();
  const form = useForm<z.input<typeof passwordFormSchema>>({ resolver: zodResolver(passwordFormSchema), defaultValues: { current: "", password: "", confirm: "" } });
  const { register, handleSubmit, formState, setError, reset } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await changePasswordAction(values);
    if (!res.ok) {
      setMessage(res.fieldErrors ? undefined : res.message);
      applyServerErrors(res, setError);
      return;
    }
    toast.success("パスワードを変更しました。ほかの端末からはログアウトされました");
    reset();
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormError message={message} />
      <Field id="current" label="現在のパスワード" error={e.current?.message}>
        <PasswordInput id="current" autoComplete="current-password" aria-invalid={!!e.current} {...register("current")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="password" label="新しいパスワード" hint="英字と数字を含む8文字以上" error={e.password?.message}>
          <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!e.password} {...register("password")} />
        </Field>
        <Field id="confirm" label="新しいパスワード（確認）" error={e.confirm?.message}>
          <PasswordInput id="confirm" autoComplete="new-password" aria-invalid={!!e.confirm} {...register("confirm")} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="outline" className="rounded-full px-6" disabled={formState.isSubmitting}>
          {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          パスワードを変更
        </Button>
      </div>
    </form>
  );
}

const emailFormSchema = z.object({
  email: z.email("メールアドレスの形式が正しくありません").max(254, "254文字以内で入力してください"),
  current: z.string().min(1, "現在のパスワードを入力してください").max(72),
});

export function EmailForm() {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  const [, startRefresh] = useTransition();
  const form = useForm<z.input<typeof emailFormSchema>>({ resolver: zodResolver(emailFormSchema), defaultValues: { email: "", current: "" } });
  const { register, handleSubmit, formState, setError, reset } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await changeEmailAction(values);
    if (!res.ok) {
      setMessage(res.fieldErrors ? undefined : res.message);
      applyServerErrors(res, setError);
      return;
    }
    if (res.data?.pending) {
      toast.success("確認メールを送信しました。メール内のリンクを開くと変更が完了します");
    } else {
      toast.success("メールアドレスを変更しました。次回から新しいメールアドレスでログインしてください");
    }
    reset();
    startRefresh(() => router.refresh());
  });
  return (
    <form onSubmit={onSubmit} className="mt-4 grid gap-4" noValidate>
      <FormError message={message} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="new-email" label="新しいメールアドレス" error={e.email?.message}>
          <Input id="new-email" type="email" autoComplete="email" aria-invalid={!!e.email} {...register("email")} />
        </Field>
        <Field id="email-current" label="現在のパスワード" error={e.current?.message}>
          <PasswordInput id="email-current" autoComplete="current-password" aria-invalid={!!e.current} {...register("current")} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="outline" className="rounded-full px-6" disabled={formState.isSubmitting}>
          {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          メールアドレスを変更
        </Button>
      </div>
    </form>
  );
}

export function BlockList({ items }: { items: { blocked_id: string; nickname: string; avatar_url: string | null }[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startRefresh] = useTransition();
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-secondary p-4 text-sm text-muted-foreground">
        <ShieldOff className="size-4 shrink-0" aria-hidden />
        ブロック中のユーザーはいません。
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-xl border">
      {items.map((b) => (
        <li key={b.blocked_id} className="flex items-center gap-3 p-3">
          <UserAvatar name={b.nickname} src={b.avatar_url} className="size-10" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{b.nickname}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={pendingId === b.blocked_id}
            onClick={async () => {
              setPendingId(b.blocked_id);
              try {
                await api("/api/blocks", { body: { userId: b.blocked_id, action: "unblock" } });
                toast.success(`${b.nickname} さんのブロックを解除しました`);
                startRefresh(() => router.refresh());
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setPendingId(null);
              }
            }}
          >
            {pendingId === b.blocked_id && <Loader2 className="animate-spin" aria-hidden />}
            解除
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Contest the latest moderation action (the only form a suspended member can still send). */
export function AppealForm() {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <form
      className="mt-4 grid gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setMessage(undefined);
          const res = await submitAppealAction({ body });
          if (!res.ok) {
            setMessage(res.fieldErrors?.body ?? res.message);
            return;
          }
          toast.success("異議申し立てを受け付けました");
          setBody("");
          router.refresh();
        });
      }}
    >
      <Field id="appeal" label="異議申し立て" hint="措置の内容に誤りがあると思われる場合は、その理由を具体的にお書きください" error={message}>
        <Textarea id="appeal" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={!!message} aria-describedby={describedBy("appeal", message, true)} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="outline" className="rounded-full px-6" disabled={pending || body.trim().length < 10}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          異議申し立てを送信
        </Button>
      </div>
    </form>
  );
}

export function DeleteAccount() {
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive" className="rounded-full">
          <UserX aria-hidden />
          退会する
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>本当に退会しますか？</AlertDialogTitle>
          <AlertDialogDescription>
            プロフィール・お気に入り・お知らせは削除され、元に戻せません。予定中の通話予約は自動でキャンセルされます。決済などの取引記録は、法令に基づき匿名化して保管されます。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-2">
          <label htmlFor="confirm-delete" className="text-sm font-bold">
            確認のため「退会する」と入力してください
          </label>
          <Input id="confirm-delete" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          <FormError message={message} />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>キャンセル</AlertDialogCancel>
          <Button
            type="button"
            className="bg-destructive text-white hover:bg-destructive/90"
            disabled={pending || confirm !== "退会する"}
            onClick={() =>
              start(async () => {
                setMessage(undefined);
                const res = await deleteAccountAction({ confirm });
                if (res && !res.ok) setMessage(res.message);
              })
            }
          >
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            退会する
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
