"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { CircleCheck, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/common/native-select";
import { Field, FormError, describedBy } from "@/components/forms/field";
import { contactSchema } from "@/lib/schemas";
import { submitContactAction } from "@/app/(site)/(info)/contact/actions";
import { CONTACT_CATEGORIES, type ContactCategory } from "./contact-categories";

type Values = z.input<typeof contactSchema>;

const HINTS: Partial<Record<ContactCategory, string>> = {
  payment: "領収番号（TR-から始まる番号）や通話の日時がわかる場合はお書き添えください。",
  report: "相手のニックネーム、通話の日時、起きたことをできるだけ具体的にお書きください。緊急の危険がある場合は110番へ通報してください。",
  account: "利用制限への異議申し立ての場合は、その旨と理由をお書きください。",
  call: "ご利用の端末（iPhone / Android / パソコン）とブラウザの種類をお書き添えいただくと調査がスムーズです。",
};

export function ContactForm({ defaultEmail, defaultName, defaultCategory, loggedIn }: { defaultEmail: string; defaultName: string; defaultCategory: ContactCategory; loggedIn: boolean }) {
  const [message, setMessage] = useState<string>();
  const [done, setDone] = useState<{ reference: string; email: string } | null>(null);
  const [website, setWebsite] = useState("");
  const { register, handleSubmit, formState, setError, watch, reset } = useForm<Values>({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: defaultName, email: defaultEmail, category: defaultCategory, subject: "", body: "" },
  });
  const category = watch("category");
  const bodyLength = watch("body")?.length ?? 0;
  const errors = formState.errors;

  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await submitContactAction({ ...values, name: values.name?.trim() ? values.name : null, website });
    if (!res.ok) {
      setMessage(res.message);
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k as keyof Values, { message: v });
      return;
    }
    setDone({ reference: res.data?.reference ?? "", email: values.email });
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  if (done) {
    return (
      <div role="status" className="rounded-3xl border border-border/80 bg-white p-6 text-center shadow-card md:p-8">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-success-soft text-success">
          <CircleCheck className="size-7" aria-hidden />
        </span>
        <h2 className="mt-4 text-xl">お問い合わせを受け付けました</h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          内容を確認のうえ、<strong className="text-foreground">{done.email}</strong> 宛てにご連絡します。
          <br className="hidden sm:inline" />
          通常、3営業日以内を目安にお返事しています。
        </p>
        {done.reference && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-1.5 text-sm">
            受付番号<strong className="font-mono tracking-wider">{done.reference}</strong>
          </p>
        )}
        <p className="mt-4 text-xs text-muted-foreground">返信メールが届かない場合は、迷惑メールフォルダもご確認ください。</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline" className="rounded-full">
            <Link href={loggedIn ? "/mypage" : "/"}>{loggedIn ? "マイページへ" : "トップページへ"}</Link>
          </Button>
          <Button
            variant="ghost"
            className="rounded-full"
            onClick={() => {
              reset({ name: defaultName, email: defaultEmail, category: defaultCategory, subject: "", body: "" });
              setDone(null);
            }}
          >
            別のお問い合わせをする
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5 rounded-3xl border border-border/80 bg-white p-5 shadow-card md:p-7" noValidate>
      <FormError message={message} />
      <Field id="category" label="お問い合わせの種類" required error={errors.category?.message} hint={category ? HINTS[category] : undefined}>
        <NativeSelect id="category" aria-invalid={!!errors.category} aria-describedby={describedBy("category", errors.category?.message, !!(category && HINTS[category]))} {...register("category")}>
          {(Object.entries(CONTACT_CATEGORIES) as [ContactCategory, string][]).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="name" label="お名前（ニックネーム可）" error={errors.name?.message}>
          <Input id="name" autoComplete="nickname" maxLength={50} aria-invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field id="email" label="返信先メールアドレス" required error={errors.email?.message} hint={loggedIn ? "登録中のメールアドレスを入力しています" : undefined}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            aria-invalid={!!errors.email}
            aria-describedby={describedBy("email", errors.email?.message, loggedIn)}
            {...register("email")}
          />
        </Field>
      </div>
      <Field id="subject" label="件名" required error={errors.subject?.message}>
        <Input id="subject" maxLength={100} aria-invalid={!!errors.subject} aria-describedby={describedBy("subject", errors.subject?.message)} {...register("subject")} />
      </Field>
      <Field
        id="body"
        label="お問い合わせ内容"
        required
        error={errors.body?.message}
        hint={<span className="tabular">{bodyLength.toLocaleString("ja-JP")} / 4,000文字</span>}
      >
        <Textarea
          id="body"
          rows={8}
          maxLength={4000}
          className="min-h-40 bg-white"
          placeholder="できるだけ具体的にお書きください（パスワードやカード番号は書かないでください）"
          aria-invalid={!!errors.body}
          aria-describedby={describedBy("body", errors.body?.message, true)}
          {...register("body")}
        />
      </Field>
      {/* Honeypot: hidden from people and assistive tech; bots tend to fill every field. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="website">ウェブサイト</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <p className="text-xs leading-6 text-muted-foreground">
        送信いただいた内容は、<Link href="/privacy" className="font-medium text-primary underline underline-offset-2">プライバシーポリシー</Link>
        に従い、お問い合わせへの対応のためにのみ利用します。
      </p>
      <Button type="submit" size="lg" disabled={formState.isSubmitting} className="w-full rounded-full sm:w-auto sm:justify-self-end sm:px-8">
        {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        送信する
      </Button>
    </form>
  );
}
