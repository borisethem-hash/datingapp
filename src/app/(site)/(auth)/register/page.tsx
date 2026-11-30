import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { getEnv } from "@/server/env";
import { GoogleButton, RegisterForm } from "../auth-forms";

export const metadata: Metadata = { title: "無料会員登録", description: "メールアドレスまたはGoogleアカウントで無料登録できます。" };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/mypage");
  const demo = getEnv().demoMode;
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-2xl font-bold">無料会員登録</h1>
      <p className="mt-1 text-sm text-muted-foreground">登録は無料です。通話料金は通話した分だけかかります。ご利用は18歳以上の方に限ります。</p>
      <div className="mt-6 grid gap-6">
        {!demo && (
          <>
            <GoogleButton />
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              またはメールアドレスで登録
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}
        {demo && <p className="rounded-md bg-[#FFF8E6] p-3 text-xs">デモモードでは確認メールの送信を省略し、登録後すぐにログインします。</p>}
        <RegisterForm />
        <p className="text-center text-sm">
          既にアカウントをお持ちの方は
          <Link href="/login" className="font-bold text-primary hover:underline">
            ログイン
          </Link>
        </p>
      </div>
    </div>
  );
}
