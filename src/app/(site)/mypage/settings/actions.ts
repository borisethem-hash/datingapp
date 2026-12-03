"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";
import { requireApiPermission, requireApiUser } from "@/server/auth/session";
import { runAction } from "@/server/http/action";
import { rateLimit } from "@/server/services/rate-limit";
import { createAppeal } from "@/server/services/reports";
import { deleteAccount, updateProfile } from "@/server/services/users";
import { profileSchema, zodFieldErrors, type ActionResult } from "@/lib/schemas";

export async function updateProfileAction(input: unknown): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  const result = await runAction(async () => {
    const user = await requireApiPermission("profile:edit");
    const bio = parsed.data.bio?.trim() ? parsed.data.bio.trim() : null;
    await updateProfile(user.id, { nickname: parsed.data.nickname, bio });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Suspended members keep access to this action: it is their way to contest the suspension. */
export async function submitAppealAction(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ body: z.string().trim().min(10, "10文字以上で入力してください").max(2000, "2000文字以内で入力してください") }).safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  return runAction(async () => {
    const user = await requireApiUser();
    await rateLimit(`appeal:${user.id}`, 3, 86400);
    await createAppeal(user, parsed.data.body);
    revalidatePath("/mypage/settings");
  });
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "現在のパスワードを入力してください").max(72),
    password: z
      .string()
      .min(8, "パスワードは8文字以上で入力してください")
      .max(72, "パスワードは72文字以内で入力してください")
      .regex(/[A-Za-z]/, "英字を1文字以上含めてください")
      .regex(/[0-9]/, "数字を1文字以上含めてください"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "パスワードが一致しません" })
  .refine((v) => v.password !== v.current, { path: ["password"], message: "現在と異なるパスワードを設定してください" });

export async function changePasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  return runAction(async () => {
    const user = await requireApiUser();
    await rateLimit(`password-change:${user.id}`, 5, 900);
    if (!user.email) throw Errors.invalid("メールアドレスが登録されていないため変更できません");
    const wrong = () => Errors.invalid("現在のパスワードが正しくありません", { fieldErrors: { current: "現在のパスワードが正しくありません" } });
    if (getEnv().demoMode) {
      const { getDb, maybeOne } = await import("@/server/db");
      const { verifyPassword } = await import("@/server/crypto");
      const { demoUpdatePassword } = await import("@/server/auth/demo");
      const row = await maybeOne<{ encrypted_password: string | null }>(await getDb(), "select encrypted_password from auth.users where id = $1", [user.id]);
      if (!(await verifyPassword(parsed.data.current, row?.encrypted_password ?? null))) throw wrong();
      await demoUpdatePassword(user.id, parsed.data.password);
      return;
    }
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    // Re-authenticate first so a hijacked session alone cannot change the password.
    const { error: authError } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
    if (authError) {
      if (authError.status === 429) throw Errors.rateLimited();
      throw wrong();
    }
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) {
      const msg = error.code === "weak_password" ? "より強いパスワードを設定してください" : "パスワードを変更できませんでした。時間をおいて再度お試しください";
      throw Errors.invalid(msg, { fieldErrors: { password: msg } });
    }
    // Keep this device signed in, end every other session.
    await supabase.auth.signOut({ scope: "others" });
  });
}

const emailSchema = z.object({
  email: z.email("メールアドレスの形式が正しくありません").max(254),
  current: z.string().min(1, "現在のパスワードを入力してください").max(72),
});

/**
 * Changes the login e-mail address after re-entering the password. With AUTH_REQUIRE_EMAIL_CONFIRMATION
 * on, Supabase mails a confirmation link and the address changes only once it is opened ("pending").
 */
export async function changeEmailAction(input: unknown): Promise<ActionResult<{ pending: boolean }>> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  const email = parsed.data.email.trim().toLowerCase();
  const result = await runAction(async () => {
    const user = await requireApiUser();
    await rateLimit(`email-change:${user.id}`, 5, 3600);
    if (!user.email) throw Errors.invalid("メールアドレスが登録されていないため変更できません");
    if (user.email.toLowerCase() === email) throw Errors.invalid("現在と同じメールアドレスです", { fieldErrors: { email: "現在と同じメールアドレスです" } });
    const wrong = () => Errors.invalid("現在のパスワードが正しくありません", { fieldErrors: { current: "現在のパスワードが正しくありません" } });
    const taken = () => Errors.invalid("このメールアドレスは既に使われています", { fieldErrors: { email: "このメールアドレスは既に使われています" } });
    const { getDb, maybeOne } = await import("@/server/db");
    const { audit } = await import("@/server/services/audit");
    const db = await getDb();

    if (getEnv().demoMode) {
      const { verifyPassword } = await import("@/server/crypto");
      const row = await maybeOne<{ encrypted_password: string | null }>(db, "select encrypted_password from auth.users where id = $1", [user.id]);
      if (!(await verifyPassword(parsed.data.current, row?.encrypted_password ?? null))) throw wrong();
      if (await maybeOne(db, "select 1 from auth.users where lower(email) = $1 and id <> $2", [email, user.id])) throw taken();
      await db.query("update auth.users set email = $2 where id = $1", [user.id, email]);
      await audit(db, { actorId: user.id, action: "user.email_changed", targetType: "user", targetId: user.id });
      return { pending: false };
    }

    const { supabaseAdmin, supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    // Re-authenticate first so a hijacked session alone cannot take over the account.
    const { error: authError } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
    if (authError) {
      if (authError.status === 429) throw Errors.rateLimited();
      throw wrong();
    }
    const failed = (code: string | undefined) => {
      if (code === "email_exists" || code === "user_already_exists") return taken();
      if (code === "email_address_invalid" || code === "validation_failed") {
        return Errors.invalid("このメールアドレスは使用できません", { fieldErrors: { email: "このメールアドレスは使用できません" } });
      }
      return Errors.invalid("メールアドレスを変更できませんでした。時間をおいて再度お試しください");
    };
    if (getEnv().requireEmailConfirmation) {
      const { error } = await supabase.auth.updateUser(
        { email },
        { emailRedirectTo: `${getEnv().appUrl}/auth/confirm?next=${encodeURIComponent("/mypage/settings")}` },
      );
      if (error) throw failed(error.code);
      await audit(db, { actorId: user.id, action: "user.email_change_requested", targetType: "user", targetId: user.id });
      return { pending: true };
    }
    const { error } = await supabaseAdmin().auth.admin.updateUserById(user.id, { email, email_confirm: true });
    if (error) throw failed(error.code);
    await audit(db, { actorId: user.id, action: "user.email_changed", targetType: "user", targetId: user.id });
    return { pending: false };
  });
  if (result.ok) revalidatePath("/mypage/settings");
  return result;
}

export async function deleteAccountAction(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ confirm: z.literal("退会する") }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "確認のため「退会する」と入力してください" };
  const result = await runAction(async () => {
    const user = await requireApiUser();
    await deleteAccount(user);
    if (getEnv().demoMode) {
      const { demoSignOut } = await import("@/server/auth/demo");
      await demoSignOut();
    } else {
      const { supabaseServer } = await import("@/server/auth/supabase");
      // The auth user is already gone; this only clears the session cookies on this device.
      await (await supabaseServer()).auth.signOut({ scope: "local" }).catch(() => undefined);
    }
  });
  if (!result.ok) return result;
  redirect("/?goodbye=1");
}
