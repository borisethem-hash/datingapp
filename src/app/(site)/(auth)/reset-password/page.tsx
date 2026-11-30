import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getEnv } from "@/server/env";
import { ResetForm } from "../auth-forms";
import { AuthShell, Notice } from "../auth-shell";

export const metadata: Metadata = { title: "新しいパスワードの設定", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  // Production: the recovery link signs the user in via /auth/callback; without that session the
  // password cannot be changed, so explain instead of showing a form that is bound to fail.
  let hasRecoverySession = true;
  if (!getEnv().demoMode) {
    const { supabaseServer } = await import("@/server/auth/supabase");
    const { data } = await (await supabaseServer()).auth.getUser();
    hasRecoverySession = Boolean(data.user);
  }
  return (
    <AuthShell title="新しいパスワードの設定" description="今後のログインに使うパスワードを決めてください。">
      {hasRecoverySession ? (
        <ResetForm token={token} />
      ) : (
        <>
          <Notice tone="danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            再設定リンクの有効期限が切れているか、別のブラウザで開かれています。お手数ですが、もう一度メールを送信してください。
          </Notice>
          <Button asChild size="lg" className="w-full rounded-full">
            <Link href="/forgot-password">再設定メールを送る</Link>
          </Button>
        </>
      )}
    </AuthShell>
  );
}
