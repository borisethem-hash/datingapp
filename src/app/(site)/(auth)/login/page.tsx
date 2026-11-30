import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleCheck, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { getEnv } from "@/server/env";
import { safeNextPath } from "@/lib/schemas";
import { GoogleButton, LoginForm } from "../auth-forms";
import { demoQuickLogin } from "../demo-actions";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/server/demo/seed";

export const metadata: Metadata = { title: "ログイン", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next);
  if (await getCurrentUser()) redirect(next);
  const demo = getEnv().demoMode;
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-2xl font-bold">ログイン</h1>
      {sp.reset && (
        <p className="mt-4 flex items-center gap-2 rounded-md bg-[#E6F4EC] p-3 text-sm text-success">
          <CircleCheck className="size-4" aria-hidden />
          パスワードを変更しました。新しいパスワードでログインしてください。
        </p>
      )}
      {sp.error && <p className="mt-4 rounded-md bg-[#FDECEC] p-3 text-sm text-destructive">認証に失敗しました。もう一度お試しください。</p>}
      {demo && (
        <section className="mt-5 rounded-lg border border-highlight/60 bg-[#FFF8E6] p-4">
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
                <Button type="submit" variant="outline" size="sm" className="w-full" title={DEMO_ACCOUNTS[role]}>
                  {label}
                </Button>
              </form>
            ))}
          </div>
        </section>
      )}
      <div className="mt-6 grid gap-6">
        <LoginForm next={next} />
        {!demo && (
          <>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              または
              <span className="h-px flex-1 bg-border" />
            </div>
            <GoogleButton next={next} />
          </>
        )}
        <p className="text-center text-sm">
          はじめての方は
          <Link href={`/register${sp.next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-bold text-primary hover:underline">
            無料会員登録
          </Link>
        </p>
      </div>
    </div>
  );
}
