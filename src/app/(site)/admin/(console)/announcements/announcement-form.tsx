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
import { createAnnouncementAction, updateAnnouncementAction } from "./actions";

const DEFAULTS: AnnouncementInput = { title: "", body: "", audience: "all", publish: true };

interface EditTarget {
  id: string;
  published: boolean;
  values: AnnouncementInput;
}

/** Creates an announcement, or edits an existing one when `edit` is given. */
export function AnnouncementForm({ edit, onDone }: { edit?: EditTarget; onDone?: () => void }) {
  const p = edit ? `ann-${edit.id}` : "ann";
  const [message, setMessage] = useState<string>();
  const form = useForm<AnnouncementInput>({ resolver: zodResolver(announcementSchema), defaultValues: edit?.values ?? DEFAULTS });
  const { register, control, handleSubmit, formState, setError, reset, watch } = form;
  const e = formState.errors;
  const publish = watch("publish");

  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const notifies = values.publish && !edit?.published;
    if (notifies && !window.confirm("公開すると、対象のユーザー全員に通知が送信されます。よろしいですか？")) return;
    const res = edit ? await updateAnnouncementAction(edit.id, values) : await createAnnouncementAction(values);
    if (!res.ok) {
      setMessage(res.message);
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k as keyof AnnouncementInput, { message: v });
      return;
    }
    toast.success(notifies ? "お知らせを公開し、通知を送信しました" : edit?.published ? "お知らせを更新しました" : "お知らせを下書き保存しました");
    if (edit) onDone?.();
    else reset(DEFAULTS);
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <Field id={`${p}-title`} label="タイトル" required error={e.title?.message}>
        <Input id={`${p}-title`} maxLength={100} aria-invalid={!!e.title} {...register("title")} />
      </Field>
      <Field id={`${p}-body`} label="本文" required hint="通知には先頭200文字が表示されます" error={e.body?.message}>
        <Textarea id={`${p}-body`} maxLength={5000} rows={6} aria-invalid={!!e.body} {...register("body")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${p}-audience`} label="配信対象">
          <NativeSelect id={`${p}-audience`} {...register("audience")}>
            <option value="all">全員</option>
            <option value="customers">購入者のみ（出品者以外）</option>
            <option value="creators">出品者のみ</option>
          </NativeSelect>
        </Field>
        {!edit?.published && <Controller
          control={control}
          name="publish"
          render={({ field }) => (
            <div className="flex items-center justify-between gap-3 self-end rounded-xl border border-border/80 p-3">
              <label htmlFor={`${p}-publish`} className="text-sm">
                <span className="block font-bold">すぐに公開する</span>
                <span className="block text-xs text-muted-foreground">オフの場合は下書きとして保存します</span>
              </label>
              <Switch id={`${p}-publish`} checked={field.value} onCheckedChange={field.onChange} />
            </div>
          )}
        />}
      </div>
      <FormError message={message} />
      <div>
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          {edit?.published ? "変更を保存" : publish ? "公開して通知する" : "下書き保存"}
        </Button>
      </div>
    </form>
  );
}
