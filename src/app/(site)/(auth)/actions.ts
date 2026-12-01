"use server";

import { redirect } from "next/navigation";
import type { AuthError } from "@supabase/supabase-js";
import { getEnv } from "@/server/env";
import { Errors, isAppError } from "@/server/errors";
import { rateLimit } from "@/server/services/rate-limit";
import { processAvatar, recordConsents, saveAvatar } from "@/server/services/users";
import { getCurrentUser, loadSessionUser } from "@/server/auth/session";
import { getAuthProviders } from "@/server/auth/providers";
import { forgetRegisteredEmail, rememberRegisteredEmail } from "@/server/auth/registered";
import { sendEmail } from "@/server/providers/email";
import { getSettings } from "@/server/services/settings";
import { recordAnalytics } from "@/server/services/analytics";
import { requestMeta, runAction } from "@/server/http/action";
import {
  forgotSchema,
  loginSchema,
  onboardingSchema,
  registerSchema,
  resetSchema,
  safeNextPath,
  zodFieldErrors,
  type ActionResult,
} from "@/lib/schemas";
import { z } from "zod";
import { isAdult } from "@/domain/identity";
import { jstDateString } from "@/domain/time";

/** Supabase Auth error codes → messages that are safe to show (no account enumeration). */
function authErrorMessage(error: AuthError, fallback: string): string {
  switch (error.code) {
    case "over_email_send_rate_limit":
      return "メールの送信回数が上限に達しました。しばらく時間をおいてから再度お試しください";
    case "over_request_rate_limit":
      return "リクエストが多すぎます。しばらく時間をおいてから再度お試しください";
    case "email_address_invalid":
      return "このメールアドレスは使用できません。別のメールアドレスをお試しください";
    case "email_address_not_authorized":
      return "現在、このメールアドレスへ確認メールを送信できません。運営者にお問い合わせください";
    case "signup_disabled":
    case "email_provider_disabled":
      return "現在、新規登録を受け付けていません";
    case "weak_password":
      return "より強いパスワードを設定してください（英字と数字を含む8文字以上）";
    case "same_password":
      return "現在と異なるパスワードを設定してください";
    case "user_already_exists":
    case "email_exists":
      return "このメールアドレスは既に登録されています。ログインしてください";
    default:
      if (error.status === 429) return "リクエストが多すぎます。しばらく時間をおいてから再度お試しください";
      return fallback;
  }
}

export async function loginAction(input: unknown): Promise<ActionResult<{ unconfirmed?: boolean }>> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  const meta = await requestMeta();
  let unconfirmed = false;
  const result = await runAction(async () => {
    await rateLimit(`login:${meta.ipHash ?? "x"}`, 20, 600);
    await rateLimit(`login-email:${parsed.data.email.toLowerCase()}`, 10, 600);
    if (getEnv().demoMode) {
      const { demoSignIn } = await import("@/server/auth/demo");
      const id = await demoSignIn(parsed.data.email, parsed.data.password);
      if (!id) throw Errors.invalid("メールアドレスまたはパスワードが正しくありません");
      return;
    }
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    const credentials = { email: parsed.data.email, password: parsed.data.password };
    let attempt = await supabase.auth.signInWithPassword(credentials);
    // Confirmation e-mails are switched off: an account registered while they were still required is
    // confirmed here instead (Supabase reports email_not_confirmed only after the password matched).
    if (attempt.error?.code === "email_not_confirmed" && !getEnv().requireEmailConfirmation) {
      const { confirmPendingEmail } = await import("@/server/auth/accounts");
      if (await confirmPendingEmail(credentials.email)) attempt = await supabase.auth.signInWithPassword(credentials);
    }
    const { data, error } = attempt;
    if (error) {
      if (error.code === "email_not_confirmed") {
        unconfirmed = true;
        throw Errors.invalid("メールアドレスの確認が完了していません。届いたメールのリンクを開いてください");
      }
      if (error.status === 429) throw Errors.invalid(authErrorMessage(error, ""));
      throw Errors.invalid("メールアドレスまたはパスワードが正しくありません");
    }
    // Credentials are valid, but the account itself must still be usable.
    const profile = await loadSessionUser(data.user.id);
    if (!profile || profile.status === "banned") {
      await supabase.auth.signOut();
      throw Errors.forbidden(
        profile ? "このアカウントは利用停止されています。お問い合わせフォームからご連絡ください" : "このアカウントはご利用いただけません",
      );
    }
  });
  if (!result.ok) return { ...result, data: unconfirmed ? { unconfirmed } : undefined };
  await forgetRegisteredEmail();
  redirect(safeNextPath(parsed.data.next));
}

const resendSchema = z.object({ email: z.email().max(254) });

/** Re-sends the sign-up confirmation e-mail. Always reports success (no account enumeration). */
export async function resendConfirmationAction(input: unknown): Promise<ActionResult> {
  const parsed = resendSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "メールアドレスの形式が正しくありません" };
  if (getEnv().demoMode) return { ok: true };
  const meta = await requestMeta();
  return runAction(async () => {
    await rateLimit(`resend:${meta.ipHash ?? "x"}`, 5, 3600);
    await rateLimit(`resend-email:${parsed.data.email.toLowerCase()}`, 3, 3600);
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: parsed.data.email,
      options: { emailRedirectTo: `${getEnv().appUrl}/auth/callback?next=/mypage` },
    });
    if (error && (error.status === 429 || error.code?.startsWith("over_"))) throw Errors.invalid(authErrorMessage(error, ""));
  });
}

/**
 * Where a successful sign-up lands:
 *  - "login":   account created and confirmed, no e-mail sent → login page (AUTH_REQUIRE_EMAIL_CONFIRMATION off)
 *  - "confirm": confirmation e-mail sent → "check your inbox" screen (AUTH_REQUIRE_EMAIL_CONFIRMATION=true)
 *  - "session": already signed in (demo mode, or Supabase itself has "Confirm email" off) → my page
 */
type RegisterOutcome = { next: "login" | "confirm" | "session"; email: string };

export async function registerAction(input: unknown): Promise<ActionResult<{ needsConfirmation: boolean; email: string }>> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  const meta = await requestMeta();
  const v = parsed.data;
  const next = v.next ? safeNextPath(v.next) : null;
  // Optional profile photo, sent as a Blob alongside the fields (already resized in the browser).
  const rawAvatar = (input as { avatar?: unknown }).avatar;
  const avatarFile = rawAvatar instanceof Blob && rawAvatar.size > 0 ? rawAvatar : null;
  const result = await runAction(async (): Promise<RegisterOutcome> => {
    await rateLimit(`register:${meta.ipHash ?? "x"}`, 20, 3600);
    const consent = { dateOfBirth: v.dateOfBirth, agreeTerms: v.agreeTerms, agreePrivacy: v.agreePrivacy, confirmAdult: v.confirmAdult };
    // Validate age / consent before creating the account.
    if (!isAdult(v.dateOfBirth, jstDateString(new Date()))) throw Errors.forbidden("本サービスは18歳以上の方のみご利用いただけます");
    // Check the photo before the account exists, so a bad image never leaves a half-created account.
    let avatar: Awaited<ReturnType<typeof processAvatar>> | null = null;
    if (avatarFile) {
      try {
        avatar = await processAvatar(avatarFile);
      } catch (e) {
        if (isAppError(e)) throw Errors.invalid(e.message, { fieldErrors: { avatar: e.message } });
        throw e;
      }
    }
    /** Everything stored next to the new account: consent records, then the photo. */
    const complete = async (userId: string) => {
      await recordConsents(userId, consent, meta);
      if (avatar) await saveAvatar(userId, avatar);
    };
    if (getEnv().demoMode) {
      const { demoSignUp, demoCreateSession } = await import("@/server/auth/demo");
      const created = await demoSignUp(v.email, v.password, v.nickname);
      if (created === "exists") throw Errors.conflict("このメールアドレスは既に登録されています");
      await complete(created.id);
      await demoCreateSession(created.id);
      await recordAnalytics({ eventType: "signup", userId: created.id });
      return { next: "session", email: v.email };
    }
    if (!getEnv().requireEmailConfirmation) {
      // Test phase: no confirmation e-mail. The account is created confirmed and the member logs in next.
      const { createConfirmedAccount, discardAccount } = await import("@/server/auth/accounts");
      const userId = await createConfirmedAccount({ email: v.email, password: v.password, nickname: v.nickname });
      try {
        await complete(userId);
      } catch (e) {
        // Keep sign-up all-or-nothing: an account without its consents / photo would be half-registered.
        await discardAccount(userId);
        throw e;
      }
      await recordAnalytics({ eventType: "signup", userId });
      return { next: "login", email: v.email };
    }
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.signUp({
      email: v.email,
      password: v.password,
      options: {
        data: { nickname: v.nickname },
        emailRedirectTo: `${getEnv().appUrl}/auth/callback?next=${encodeURIComponent(next ?? "/mypage?welcome=1")}`,
      },
    });
    if (error) {
      if (error.code === "weak_password" || error.code === "email_address_invalid") {
        const field = error.code === "weak_password" ? "password" : "email";
        throw Errors.invalid(authErrorMessage(error, ""), { fieldErrors: { [field]: authErrorMessage(error, "") } });
      }
      throw Errors.invalid(authErrorMessage(error, "登録できませんでした。時間をおいて再度お試しください"));
    }
    // Supabase returns a user with no identities when the e-mail already exists (no enumeration).
    if (data.user && (data.user.identities?.length ?? 0) > 0) {
      await complete(data.user.id);
      await recordAnalytics({ eventType: "signup", userId: data.user.id });
    }
    return { next: data.session ? "session" : "confirm", email: v.email };
  });
  const outcome = result.data;
  if (!result.ok || !outcome) return { ok: false, message: result.message, fieldErrors: result.fieldErrors };
  const landing = next ?? "/mypage?welcome=1";
  if (outcome.next === "confirm") return { ok: true, data: { needsConfirmation: true, email: outcome.email } };
  if (outcome.next === "session") redirect(landing);
  await rememberRegisteredEmail(outcome.email);
  redirect(`/login?${new URLSearchParams({ registered: "1", next: landing })}`);
}

export async function googleSignInAction(next?: string): Promise<ActionResult> {
  if (getEnv().demoMode) return { ok: false, message: "デモモードではGoogleログインは利用できません" };
  if (!(await getAuthProviders()).google) return { ok: false, message: "現在Googleログインはご利用いただけません" };
  const { supabaseServer } = await import("@/server/auth/supabase");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${getEnv().appUrl}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}` },
  });
  if (error || !data.url) return { ok: false, message: "Googleログインを開始できませんでした" };
  redirect(data.url);
}

export async function forgotPasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = forgotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const meta = await requestMeta();
  return runAction(async () => {
    await rateLimit(`forgot:${meta.ipHash ?? "x"}`, 5, 3600);
    await rateLimit(`forgot-email:${parsed.data.email.toLowerCase()}`, 3, 3600);
    const env = getEnv();
    if (env.demoMode) {
      const { demoCreatePasswordReset } = await import("@/server/auth/demo");
      const token = await demoCreatePasswordReset(parsed.data.email);
      if (token) {
        const settings = await getSettings();
        await sendEmail({
          to: parsed.data.email,
          subject: `【${settings.serviceName}】パスワード再設定のご案内`,
          text: `以下のリンクから1時間以内にパスワードを再設定してください。\n${env.appUrl}/reset-password?token=${encodeURIComponent(token)}`,
        });
      }
    } else {
      const { supabaseServer } = await import("@/server/auth/supabase");
      const supabase = await supabaseServer();
      const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${env.appUrl}/auth/callback?next=/reset-password`,
      });
      // Only throttling is surfaced; every other outcome looks identical (prevents account enumeration).
      if (error && (error.status === 429 || error.code?.startsWith("over_"))) throw Errors.invalid(authErrorMessage(error, ""));
    }
  });
}

export async function resetPasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = resetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const result = await runAction(async () => {
    if (getEnv().demoMode) {
      const { demoCompletePasswordReset } = await import("@/server/auth/demo");
      if (!parsed.data.token || !(await demoCompletePasswordReset(parsed.data.token, parsed.data.password))) {
        throw Errors.invalid("リンクが無効か、有効期限が切れています。もう一度お手続きください");
      }
      return;
    }
    const { supabaseServer } = await import("@/server/auth/supabase");
    const supabase = await supabaseServer();
    const { data: who } = await supabase.auth.getUser();
    if (!who.user) throw Errors.invalid("再設定リンクの有効期限が切れています。もう一度「パスワードをお忘れの方」からお手続きください");
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) throw Errors.invalid(authErrorMessage(error, "パスワードを更新できませんでした。時間をおいて再度お試しください"));
    // A reset usually means the old password may be known to someone else: end every session.
    await supabase.auth.signOut({ scope: "global" });
  });
  if (!result.ok) return result;
  redirect("/login?reset=1");
}

export async function onboardingAction(input: unknown): Promise<ActionResult> {
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const meta = await requestMeta();
  const result = await runAction(async () => {
    const { updateProfile } = await import("@/server/services/users");
    await updateProfile(user.id, { nickname: parsed.data.nickname, bio: null });
    await recordConsents(user.id, parsed.data, meta);
  });
  if (!result.ok) return result;
  redirect(safeNextPath(parsed.data.next));
}
