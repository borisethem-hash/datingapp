import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleAlert, CircleCheck, FlaskConical, MailCheck, PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { getAuthProviders } from "@/server/auth/providers";
import { readRegisteredEmail } from "@/server/auth/registered";
import { getEnv } from "@/server/env";
import { safeNextPath } from "@/lib/schemas";
import { GoogleButton, LoginForm } from "../auth-forms";
import { AuthShell, Notice, OrDivider } from "../auth-shell";
import { demoQuickLogin } from "../demo-actions";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/server/demo/seed";

export const metadata: Metadata = { title: "ログイン", robots: { index: false } };

const ERRORS: Record<string, string> = {
  link_expired: "リンクの有効期限が切れているか、既に使用されています。もう一度お手続きください。",
  auth_callback: "認証に失敗しました。もう一度お試しください。",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string; error?: string; confirmed?: string; registered?: string }>;
}) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next);
  if (await getCurrentUser()) redirect(next);
  const demo = getEnv().demoMode;
  const providers = await getAuthProviders();
  const registeredEmail = sp.registered ? await readRegisteredEmail() : undefined;
  return (
    <AuthShell
      title={sp.registered ? "登録が完了しました" : "おかえりなさい"}
      description={sp.registered ? "続けてログインすると、すぐにご利用いただけます。" : "ログインして、話したい人とつながりましょう。"}
      showTrust
    >
      {sp.registered && (
        <Notice tone="success">
          <PartyPopper className="mt-0.5 size-4 shrink-0" aria-hidden />
          確認メールの手続きは不要です。登録したパスワードを入力してログインしてください。
        </Notice>
      )}
      {sp.reset && (
        <Notice tone="success">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          パスワードを変更しました。新しいパスワードでログインしてください。
        </Notice>
      )}
      {sp.confirmed && (
        <Notice tone="success">
          <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          メールアドレスの確認が完了しました。登録したメールアドレスとパスワードでログインしてください。
        </Notice>
      )}
      {sp.error && (
        <Notice tone="danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {ERRORS[sp.error] ?? ERRORS.auth_callback}
        </Notice>
      )}
      {demo && (
        <section className="mb-6 rounded-2xl border border-highlight/50 bg-highlight-soft p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-bold">
            <FlaskConical className="size-4" aria-hidden />
            デモアカウントでログイン
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">架空のアカウントです。パスワードはすべて「{DEMO_PASSWORD}」です。</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {(
              [
                ["customer", "購入者"],
                ["creator", "出品者（みい）"],
                ["admin", "管理者"],
                ["moderator", "運営スタッフ"],
              ] as const
            ).map(([role, label]) => (
              <form key={role} action={demoQuickLogin.bind(null, role)}>
                <Button type="submit" variant="outline" size="sm" className="w-full bg-white" title={DEMO_ACCOUNTS[role]}>
                  {label}
                </Button>
              </form>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-6">
        <LoginForm next={next} defaultEmail={registeredEmail} />
        {providers.google && (
          <>
            <OrDivider />
            <GoogleButton next={next} />
          </>
        )}
        <p className="text-center text-sm">
          はじめての方は
          <Link href={`/register${sp.next ? `?next=${encodeURIComponent(next)}` : ""}`} className="ml-1 font-bold text-primary hover:underline">
            無料会員登録
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
