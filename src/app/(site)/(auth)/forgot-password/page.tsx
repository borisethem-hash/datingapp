import type { Metadata } from "next";
import Link from "next/link";
import { getEnv } from "@/server/env";
import { ForgotForm } from "../auth-forms";

export const metadata: Metadata = { title: "パスワードの再設定", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-2xl font-bold">パスワードの再設定</h1>
      <p className="mt-1 text-sm text-muted-foreground">登録したメールアドレスに再設定用のリンクをお送りします。</p>
      {getEnv().demoMode && (
        <p className="mt-3 rounded-md bg-[#FFF8E6] p-3 text-xs">
          デモモードではメールは送信されず、
          <Link href="/demo/mailbox" className="font-bold underline">
            デモ用メールボックス
          </Link>
          に届きます。
        </p>
      )}
      <div className="mt-6">
        <ForgotForm />
      </div>
    </div>
  );
}
