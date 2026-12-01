import { z } from "zod";
import { isRealDate } from "@/domain/identity";

/** Validation schemas shared by client forms (React Hook Form) and server actions. */

const password = z
  .string()
  .min(8, "パスワードは8文字以上で入力してください")
  .max(72, "パスワードは72文字以内で入力してください")
  .regex(/[A-Za-z]/, "英字を1文字以上含めてください")
  .regex(/[0-9]/, "数字を1文字以上含めてください");

const dob = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "生年月日を入力してください").refine(isRealDate, "生年月日を正しく入力してください");

export const loginSchema = z.object({
  email: z.email("メールアドレスの形式が正しくありません").max(254),
  password: z.string().min(1, "パスワードを入力してください").max(72),
  next: z.string().max(300).optional(),
});

const registerFields = z.object({
  nickname: z.string().trim().min(1, "ニックネームを入力してください").max(30, "30文字以内で入力してください"),
  email: z.email("メールアドレスの形式が正しくありません").max(254),
  password,
  passwordConfirm: z.string().min(1, "確認のため、もう一度入力してください").max(72),
  dateOfBirth: dob,
  agreeTerms: z.literal(true, { error: "利用規約への同意が必要です" }),
  agreePrivacy: z.literal(true, { error: "プライバシーポリシーへの同意が必要です" }),
  confirmAdult: z.literal(true, { error: "18歳以上であることの確認が必要です" }),
  /** Where to land after sign-up (e.g. a creator invite link). Validated with safeNextPath(). */
  next: z.string().max(300).optional(),
});

export const registerSchema = registerFields.refine((v) => v.password === v.passwordConfirm, {
  path: ["passwordConfirm"],
  message: "パスワードが一致しません",
});

export const onboardingSchema = registerFields.pick({ dateOfBirth: true, agreeTerms: true, agreePrivacy: true, confirmAdult: true }).extend({
  nickname: z.string().trim().min(1, "ニックネームを入力してください").max(30),
  next: z.string().max(300).optional(),
});

export const forgotSchema = z.object({ email: z.email("メールアドレスの形式が正しくありません").max(254) });

export const resetSchema = z
  .object({ password, confirm: z.string(), token: z.string().max(200).optional() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "パスワードが一致しません" });

export const profileSchema = z.object({
  nickname: z.string().trim().min(1, "ニックネームを入力してください").max(30),
  bio: z.string().max(500).nullable(),
});

export const creatorApplySchema = z.object({
  displayName: z.string().trim().min(1, "表示名を入力してください").max(30),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/, "半角英小文字・数字・ハイフンで3〜32文字（先頭と末尾は英数字）"),
  dateOfBirth: dob,
  agreeCreatorTerms: z.literal(true, { error: "出品者利用規約への同意が必要です" }),
  inviteToken: z.string().max(200).nullish(),
});

export const creatorProfileSchema = z
  .object({
    displayName: z.string().trim().min(1, "表示名を入力してください").max(30),
    slug: creatorApplySchema.shape.slug,
    catchphrase: z.string().trim().max(60, "60文字以内で入力してください").nullable(),
    introduction: z.string().trim().max(3000).nullable(),
    topics: z.string().trim().max(1000).nullable(),
    availableHoursNote: z.string().trim().max(300).nullable(),
    notes: z.string().trim().max(1000).nullable(),
    acceptsReservations: z.boolean(),
    usesAiContent: z.boolean(),
    aiDisclosure: z.string().trim().max(300).nullable(),
    categoryIds: z.array(z.uuid()).max(5, "カテゴリーは5つまで選択できます"),
  })
  .refine((v) => !v.usesAiContent || (v.aiDisclosure && v.aiDisclosure.length > 0), {
    path: ["aiDisclosure"],
    message: "AIを利用している場合は、その内容を明記してください",
  });

export const contactSchema = z.object({
  name: z.string().trim().max(50).nullable(),
  email: z.email("メールアドレスの形式が正しくありません").max(254),
  category: z.enum(["account", "payment", "call", "creator", "report", "other"]),
  subject: z.string().trim().min(1, "件名を入力してください").max(100),
  body: z.string().trim().min(10, "10文字以上で入力してください").max(4000),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreatorProfileInput = z.infer<typeof creatorProfileSchema>;

export interface ActionResult<T = unknown> {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  data?: T;
}

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Only same-site relative paths are allowed as post-login redirect targets. */
export function safeNextPath(v: string | null | undefined, fallback = "/mypage"): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return fallback;
  return v;
}
