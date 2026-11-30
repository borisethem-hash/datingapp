import "server-only";
import { maybeOne, getDb } from "@/server/db";
import { Errors } from "@/server/errors";
import { supabaseAdmin } from "./supabase";

/**
 * Account creation without the confirmation e-mail (used while AUTH_REQUIRE_EMAIL_CONFIRMATION is off).
 *
 * The user is created through the Auth admin API with `email_confirm: true`, so Supabase sends no
 * e-mail and the account can sign in immediately. The `on_auth_user_created` trigger creates the
 * matching `profiles` / `user_roles` rows inside the same insert.
 */
export async function createConfirmedAccount(input: { email: string; password: string; nickname: string }): Promise<string> {
  const { data, error } = await supabaseAdmin().auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { nickname: input.nickname },
  });
  if (error || !data.user) {
    switch (error?.code) {
      case "email_exists":
      case "user_already_exists":
        throw Errors.invalid("このメールアドレスは既に登録されています。ログインしてください", {
          fieldErrors: { email: "このメールアドレスは既に登録されています" },
        });
      case "weak_password":
        throw Errors.invalid("より強いパスワードを設定してください（英字と数字を含む8文字以上）", {
          fieldErrors: { password: "より強いパスワードを設定してください" },
        });
      case "email_address_invalid":
      case "validation_failed":
        throw Errors.invalid("このメールアドレスは使用できません。別のメールアドレスをお試しください", {
          fieldErrors: { email: "このメールアドレスは使用できません" },
        });
      default:
        console.error("[auth] admin.createUser failed", error?.status, error?.code, error?.message);
        throw Errors.invalid("登録できませんでした。時間をおいて再度お試しください");
    }
  }
  return data.user.id;
}

/** Removes an account created moments ago (used to roll back a sign-up whose DB writes failed). */
export async function discardAccount(userId: string): Promise<void> {
  const { error } = await supabaseAdmin().auth.admin.deleteUser(userId);
  if (error) console.error("[auth] rollback deleteUser failed", userId, error.code, error.message);
}

/**
 * Marks a still-unconfirmed e-mail address as confirmed (accounts registered before confirmation was
 * switched off). Call only after Supabase answered `email_not_confirmed`, which it does only once the
 * password has been verified. Returns false when there is nothing to confirm.
 */
export async function confirmPendingEmail(email: string): Promise<boolean> {
  const row = await maybeOne<{ id: string }>(
    await getDb(),
    "select id from auth.users where lower(email) = lower($1) and email_confirmed_at is null and is_sso_user = false and deleted_at is null limit 1",
    [email],
  );
  if (!row) return false;
  const { error } = await supabaseAdmin().auth.admin.updateUserById(row.id, { email_confirm: true });
  if (error) {
    console.error("[auth] confirm pending e-mail failed", error.code, error.message);
    return false;
  }
  return true;
}
