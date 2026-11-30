"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/common/native-select";
import { Field, FormError } from "@/components/forms/field";
import { announcementSchema, type AnnouncementInput } from "./schema";
import { createAnnouncementAction } from "./actions";

const DEFAULTS: AnnouncementInput = { title: "", body: "", audience: "all", publish: true };

export function AnnouncementForm() {
  const [message, setMessage] = useState<string>();
  const form = useForm<AnnouncementInput>({ resolver: zodResolver(announcementSchema), defaultValues: DEFAULTS });
  const { register, control, handleSubmit, formState, setError, reset, watch } = form;
  const e = formState.errors;
  const publish = watch("publish");

  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    if (values.publish && !window.confirm("公開すると、対象のユーザー全員に通知が送信されます。よろしいですか？")) return;
    const res = await createAnnouncementAction(values);
    if (!res.ok) {
      setMessage(res.message);
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k as keyof AnnouncementInput, { message: v });
      return;
    }
    toast.success(values.publish ? "お知らせを公開し、通知を送信しました" : "お知らせを下書き保存しました");
    reset(DEFAULTS);
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <Field id="ann-title" label="タイトル" required error={e.title?.message}>
        <Input id="ann-title" maxLength={100} aria-invalid={!!e.title} {...register("title")} />
      </Field>
      <Field id="ann-body" label="本文" required hint="通知には先頭200文字が表示されます" error={e.body?.message}>
        <Textarea id="ann-body" maxLength={5000} rows={6} aria-invalid={!!e.body} {...register("body")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ann-audience" label="配信対象">
          <NativeSelect id="ann-audience" {...register("audience")}>
            <option value="all">全員</option>
            <option value="customers">購入者のみ（出品者以外）</option>
            <option value="creators">出品者のみ</option>
          </NativeSelect>
        </Field>
        <Controller
          control={control}
          name="publish"
          render={({ field }) => (
            <div className="flex items-center justify-between gap-3 self-end rounded-xl border border-border/80 p-3">
              <label htmlFor="ann-publish" className="text-sm">
                <span className="block font-bold">すぐに公開する</span>
                <span className="block text-xs text-muted-foreground">オフの場合は下書きとして保存します</span>
              </label>
              <Switch id="ann-publish" checked={field.value} onCheckedChange={field.onChange} />
            </div>
          )}
        />
      </div>
      <FormError message={message} />
      <div>
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          {publish ? "公開して通知する" : "下書き保存"}
        </Button>
      </div>
    </form>
  );
}
