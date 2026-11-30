"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/forms/field";
import { CATEGORY_ICON_OPTIONS, categoryIcon } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { categorySchema, type CategoryInput } from "./schema";
import { saveCategoryAction } from "./actions";

export interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
}

export function CategoryDialog({ category, nextSortOrder = 0 }: { category?: CategoryRow; nextSortOrder?: number }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string>();
  const defaults: CategoryInput = category
    ? {
        id: category.id,
        slug: category.slug,
        name: category.name,
        description: category.description ?? "",
        icon: category.icon ?? "",
        sortOrder: category.sort_order,
        isActive: category.is_active,
      }
    : { id: null, slug: "", name: "", description: "", icon: "", sortOrder: nextSortOrder, isActive: true };
  const form = useForm<CategoryInput>({ resolver: zodResolver(categorySchema), defaultValues: defaults });
  const { register, control, handleSubmit, formState, setError, reset } = form;
  const e = formState.errors;

  const onSubmit = handleSubmit(async (values) => {
    setMessage(undefined);
    const res = await saveCategoryAction(values);
    if (!res.ok) {
      setMessage(res.message);
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k as keyof CategoryInput, { message: v });
      return;
    }
    toast.success(category ? "カテゴリーを更新しました" : "カテゴリーを追加しました");
    setOpen(false);
    if (!category) reset(defaults);
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (formState.isSubmitting) return;
        setOpen(o);
        if (o) {
          reset(defaults);
          setMessage(undefined);
        }
      }}
    >
      <DialogTrigger asChild>
        {category ? (
          <Button size="sm" variant="outline">
            <Pencil aria-hidden />
            編集
          </Button>
        ) : (
          <Button>
            <Plus aria-hidden />
            カテゴリーを追加
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{category ? "カテゴリーを編集" : "カテゴリーを追加"}</DialogTitle>
            <DialogDescription>スラッグはURL（/categories/スラッグ）に使われます。公開後の変更は避けてください。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="cat-name" label="カテゴリー名" required error={e.name?.message}>
              <Input id="cat-name" maxLength={30} aria-invalid={!!e.name} {...register("name")} />
            </Field>
            <Field id="cat-slug" label="スラッグ" required error={e.slug?.message}>
              <Input id="cat-slug" maxLength={40} className="font-mono" autoCapitalize="off" spellCheck={false} aria-invalid={!!e.slug} {...register("slug")} />
            </Field>
          </div>
          <Field id="cat-desc" label="説明" error={e.description?.message}>
            <Textarea id="cat-desc" maxLength={300} rows={2} {...register("description")} />
          </Field>
          <Controller
            control={control}
            name="icon"
            render={({ field }) => (
              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-sm font-bold">アイコン</legend>
                <div className="flex flex-wrap gap-2" role="radiogroup">
                  {CATEGORY_ICON_OPTIONS.map((key) => {
                    const Icon = categoryIcon(key);
                    const selected = field.value === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={key}
                        title={key}
                        onClick={() => field.onChange(key)}
                        className={cn(
                          "grid size-10 place-items-center rounded-xl border transition-colors",
                          selected ? "border-primary bg-brand-soft text-primary" : "border-border bg-white hover:bg-secondary",
                        )}
                      >
                        <Icon className="size-5" aria-hidden />
                      </button>
                    );
                  })}
                </div>
                {e.icon?.message && <p className="text-xs font-medium text-destructive">{e.icon.message}</p>}
              </fieldset>
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="cat-sort" label="表示順" hint="小さい順に表示されます" error={e.sortOrder?.message}>
              <Input id="cat-sort" type="number" inputMode="numeric" step={1} className="w-32" aria-invalid={!!e.sortOrder} {...register("sortOrder", { valueAsNumber: true })} />
            </Field>
            <Controller
              control={control}
              name="isActive"
              render={({ field }) => (
                <div className="flex items-center justify-between gap-3 self-end rounded-xl border border-border/80 p-3">
                  <label htmlFor="cat-active" className="text-sm font-bold">
                    公開する
                  </label>
                  <Switch id="cat-active" checked={field.value} onCheckedChange={field.onChange} />
                </div>
              )}
            />
          </div>
          <FormError message={message} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={formState.isSubmitting}>
              キャンセル
            </Button>
            <Button type="submit" disabled={formState.isSubmitting}>
              {formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
              保存する
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
