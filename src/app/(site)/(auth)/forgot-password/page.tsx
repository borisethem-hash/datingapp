import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { getEnv } from "@/server/env";
import { ForgotForm } from "../auth-forms";
import { AuthShell, Notice } from "../auth-shell";

export const metadata: Metadata = { title: "パスワードの再設定", robots: { index: false } };

const ERRORS: Record<string, string> = {
  link_expired: "再設定リンクの有効期限が切れているか、既に使用されています。もう一度メールを送信してください。",
  other_browser: "再設定リンクは、手続きを行ったときと同じブラウザで開いてください。お手数ですが、もう一度メールを送信してください。",
  auth_callback: "認証に失敗しました。もう一度お試しください。",
};

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <AuthShell title="パスワードの再設定" description="登録したメールアドレスに再設定用のリンクをお送りします。">
      {error && (
        <Notice tone="danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {ERRORS[error] ?? ERRORS.auth_callback}
        </Notice>
      )}
      {getEnv().demoMode && (
        <p className="mb-4 rounded-xl bg-highlight-soft p-3 text-xs">
          デモモードではメールは送信されず、
          <Link href="/demo/mailbox" className="font-bold underline">
            デモ用メールボックス
          </Link>
          に届きます。
        </p>
      )}
      <ForgotForm />
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-bold text-primary hover:underline">
          ログイン画面に戻る
        </Link>
      </p>
    </AuthShell>
  );
}
