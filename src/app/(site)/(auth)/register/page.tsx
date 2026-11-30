import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { getCurrentUser } from "@/server/auth/session";
import { getAuthProviders } from "@/server/auth/providers";
import { getEnv } from "@/server/env";
import { safeNextPath } from "@/lib/schemas";
import { GoogleButton, RegisterForm } from "../auth-forms";
import { AuthShell, OrDivider } from "../auth-shell";

export const metadata: Metadata = { title: "無料会員登録", description: "メールアドレスで無料登録できます。" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = sp.next ? safeNextPath(sp.next) : undefined;
  if (await getCurrentUser()) redirect(next ?? "/mypage");
  const demo = getEnv().demoMode;
  const providers = await getAuthProviders();
  return (
    <AuthShell
      title="無料会員登録"
      description="登録は無料です。通話料金は話した分だけ。ご利用は18歳以上の方に限ります。"
      showTrust
    >
      <div className="grid gap-6">
        {providers.google && (
          <>
            <GoogleButton next={next} />
            <OrDivider label="またはメールアドレスで登録" />
          </>
        )}
        {demo && (
          <p className="flex items-start gap-2 rounded-xl bg-highlight-soft p-3 text-xs">
            <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            デモモードでは確認メールの送信を省略し、登録後すぐにログインします。
          </p>
        )}
        <RegisterForm next={next} />
        <p className="text-center text-sm">
          既にアカウントをお持ちの方は
          <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="ml-1 font-bold text-primary hover:underline">
            ログイン
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
