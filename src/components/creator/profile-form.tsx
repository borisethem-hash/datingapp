"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormError, describedBy } from "@/components/forms/field";
import { creatorProfileSchema } from "@/lib/schemas";
import { updateCreatorProfileAction } from "@/app/(site)/creator/actions";
import { cn } from "@/lib/utils";

type Values = z.input<typeof creatorProfileSchema>;

export interface ProfileFormInitial {
  displayName: string;
  slug: string;
  catchphrase: string | null;
  introduction: string | null;
  topics: string | null;
  availableHoursNote: string | null;
  notes: string | null;
  acceptsReservations: boolean;
  usesAiContent: boolean;
  aiDisclosure: string | null;
  categoryIds: string[];
}

const MAX_CATEGORIES = 5;
const nullable = (v: string | null | undefined) => (v && v.trim().length > 0 ? v.trim() : null);

function Counter({ value, max, min }: { value: string | null | undefined; max: number; min?: number }) {
  const n = value?.length ?? 0;
  return (
    <span className={cn("text-xs tabular", n > max ? "text-destructive" : min && n < min ? "text-warning" : "text-muted-foreground")}>
      {n.toLocaleString("ja-JP")} / {max.toLocaleString("ja-JP")}
    </span>
  );
}

export function CreatorProfileForm({
  initial,
  categories,
  status,
  profileBaseUrl,
}: {
  initial: ProfileFormInitial;
  categories: { id: string; name: string; description: string | null }[];
  status: string;
  profileBaseUrl: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  const form = useForm<Values>({
    resolver: zodResolver(creatorProfileSchema),
    defaultValues: {
      displayName: initial.displayName,
      slug: initial.slug,
      catchphrase: initial.catchphrase ?? "",
      introduction: initial.introduction ?? "",
      topics: initial.topics ?? "",
      availableHoursNote: initial.availableHoursNote ?? "",
      notes: initial.notes ?? "",
      acceptsReservations: initial.acceptsReservations,
      usesAiContent: initial.usesAiContent,
      aiDisclosure: initial.aiDisclosure ?? "",
      categoryIds: initial.categoryIds,
    },
  });
  const { register, handleSubmit, formState, setError, watch, setValue, reset } = form;
  const e = formState.errors;
  const selected = watch("categoryIds") ?? [];
  const usesAi = watch("usesAiContent");
  const slug = watch("slug");

  function toggleCategory(id: string) {
    const next = selected.includes(id) ? selected.filter((c) => c !== id) : [...selected, id];
    if (next.length > MAX_CATEGORIES) {
      toast.error(`カテゴリーは${MAX_CATEGORIES}つまで選択できます`);
      return;
    }
    setValue("categoryIds", next, { shouldDirty: true, shouldValidate: formState.isSubmitted });
  }

  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const payload = {
      ...values,
      catchphrase: nullable(values.catchphrase),
      introduction: nullable(values.introduction),
      topics: nullable(values.topics),
      availableHoursNote: nullable(values.availableHoursNote),
      notes: nullable(values.notes),
      aiDisclosure: values.usesAiContent ? nullable(values.aiDisclosure) : null,
    };
    const res = await updateCreatorProfileAction(payload);
    if (!res.ok) {
      setMessage(res.message);
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k as keyof Values, { message: v });
      return;
    }
    toast.success(status === "rejected" && res.data?.status === "pending_review" ? "保存して再審査を申請しました" : "プロフィールを保存しました");
    reset(values);
    router.refresh();
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-5" noValidate>
      <FormError message={message} />

      <div className="grid gap-5 md:grid-cols-2">
        <Field id="displayName" label="表示名" required error={e.displayName?.message}>
          <Input id="displayName" maxLength={30} aria-invalid={!!e.displayName} {...register("displayName")} />
        </Field>
        <Field
          id="slug"
          label="プロフィールURL"
          required
          hint={
            <span className="break-all">
              {profileBaseUrl}/creators/<strong className="text-foreground">{slug?.trim().toLowerCase() || "…"}</strong>
              {slug?.trim().toLowerCase() !== initial.slug && <span className="block text-warning">変更すると以前のURLは使えなくなります</span>}
            </span>
          }
          error={e.slug?.message}
        >
          <Input
            id="slug"
            maxLength={32}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={!!e.slug}
            aria-describedby={describedBy("slug", e.slug?.message, true)}
            {...register("slug")}
          />
        </Field>
      </div>

      <Field id="catchphrase" label="キャッチコピー" hint="一覧に表示される一言（60文字以内）" error={e.catchphrase?.message}>
        <Input id="catchphrase" maxLength={60} placeholder="例：夜のおしゃべり相手になります" aria-invalid={!!e.catchphrase} {...register("catchphrase")} />
      </Field>

      <Field
        id="introduction"
        label={
          <span className="flex items-center justify-between gap-2">
            <span>
              自己紹介<span className="ml-1 text-xs font-normal text-muted-foreground">審査の申請には20文字以上必要です</span>
            </span>
            <Counter value={watch("introduction")} max={3000} min={20} />
          </span>
        }
        error={e.introduction?.message}
      >
        <Textarea
          id="introduction"
          rows={7}
          maxLength={3000}
          placeholder="どんな人か、どんな話ができるか、通話で大切にしていることなど"
          className="bg-white"
          aria-invalid={!!e.introduction}
          {...register("introduction")}
        />
      </Field>

      <fieldset className="grid gap-2">
        <legend className="mb-1 flex w-full items-center justify-between text-sm font-bold">
          <span>
            カテゴリー<span className="ml-1 text-xs font-normal text-muted-foreground">1〜{MAX_CATEGORIES}つ選択</span>
          </span>
          <span className="text-xs font-normal text-muted-foreground tabular">
            {selected.length} / {MAX_CATEGORIES}
          </span>
        </legend>
        {categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">カテゴリーが登録されていません（運営による設定待ち）。</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const on = selected.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggleCategory(c.id)}
                  title={c.description ?? undefined}
                  className={cn(
                    "inline-flex h-9 items-center gap-1 rounded-full border px-3.5 text-sm transition-colors",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-white hover:border-brand/50",
                  )}
                >
                  {on && <Check className="size-3.5" aria-hidden />}
                  {c.name}
                </button>
              );
            })}
          </div>
        )}
        {e.categoryIds?.message && <p className="text-xs font-medium text-destructive">{e.categoryIds.message}</p>}
      </fieldset>

      <Field id="topics" label={<span className="flex items-center justify-between gap-2">話せる内容<Counter value={watch("topics")} max={1000} /></span>} error={e.topics?.message}>
        <Textarea id="topics" rows={4} maxLength={1000} placeholder="例：映画・アニメの話、仕事の愚痴聞き、ゲームの雑談 など" className="bg-white" {...register("topics")} />
      </Field>

      <Field id="availableHoursNote" label="対応しやすい時間帯のメモ" hint="例：平日は21時以降、土日は昼もOK（300文字以内）" error={e.availableHoursNote?.message}>
        <Textarea id="availableHoursNote" rows={2} maxLength={300} className="bg-white" {...register("availableHoursNote")} />
      </Field>

      <Field id="notes" label={<span className="flex items-center justify-between gap-2">注意事項<Counter value={watch("notes")} max={1000} /></span>} hint="通話前に知っておいてほしいこと（例：録音はご遠慮ください）" error={e.notes?.message}>
        <Textarea id="notes" rows={3} maxLength={1000} className="bg-white" {...register("notes")} />
      </Field>

      <div className="grid gap-3 rounded-xl bg-secondary p-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("acceptsReservations")} />
          <span>
            <span className="font-bold">予約を受け付ける</span>
            <span className="block text-xs text-muted-foreground">受付時間の設定に従って、購入者が日時を指定して予約できます。</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" {...register("usesAiContent")} />
          <span>
            <span className="font-bold">AIで生成・加工したコンテンツ（画像・音声など）を利用している</span>
            <span className="block text-xs text-muted-foreground">利用している場合は、その内容をプロフィールに明記する必要があります。</span>
          </span>
        </label>
        {usesAi && (
          <Field id="aiDisclosure" label="AI利用の内容" required error={e.aiDisclosure?.message}>
            <Textarea
              id="aiDisclosure"
              rows={2}
              maxLength={300}
              placeholder="例：プロフィール画像はAIで生成したイラストです"
              className="bg-white"
              aria-invalid={!!e.aiDisclosure}
              {...register("aiDisclosure")}
            />
          </Field>
        )}
      </div>

      {status === "approved" && (
        <p className="text-xs text-muted-foreground">承認済みのプロフィールは、保存するとすぐに公開ページへ反映されます。不適切な内容は運営により非公開となる場合があります。</p>
      )}
      {status === "rejected" && <p className="text-xs text-warning">保存すると、修正内容で自動的に再審査が申請されます。</p>}

      <div className="sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 md:bottom-4">
        <Button type="submit" size="lg" className="w-full rounded-full shadow-lift md:w-auto md:px-8" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          {formState.isDirty ? "変更を保存する" : "保存する"}
        </Button>
      </div>
    </form>
  );
}
