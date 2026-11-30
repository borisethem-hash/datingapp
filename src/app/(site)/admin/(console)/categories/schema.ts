import { z } from "zod";
import { CATEGORY_ICON_OPTIONS } from "@/lib/categories";

/** Shared by the category form (client) and saveCategoryAction (server). */
export const categorySchema = z.object({
  id: z.uuid().nullish(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,40}$/, "半角英小文字・数字・ハイフンで2〜40文字"),
  name: z.string().trim().min(1, "カテゴリー名を入力してください").max(30, "30文字以内で入力してください"),
  description: z.string().trim().max(300, "300文字以内で入力してください").nullish(),
  icon: z
    .string()
    .refine((v) => v === "" || CATEGORY_ICON_OPTIONS.includes(v), "アイコンを選択してください")
    .nullish(),
  sortOrder: z.number({ error: "数値を入力してください" }).int("整数で入力してください").min(-1000).max(10000),
  isActive: z.boolean(),
});

export type CategoryInput = z.input<typeof categorySchema>;
