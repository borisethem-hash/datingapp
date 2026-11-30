import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Info, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { MfaPanel } from "@/components/admin/mfa-panel";
import { requirePageStaff } from "@/server/auth/session";
import { getEnv } from "@/server/env";
import { safeNextPath } from "@/lib/schemas";

export const metadata: Metadata = {
  title: "多要素認証",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function AdminMfaPage({ searchParams }: Props) {
  const sp = await searchParams;
  const rawNext = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  let next = safeNextPath(rawNext, "/admin");
  // Never bounce back into this page (would loop once the session is aal2).
  if (next.startsWith("/admin/mfa")) next = "/admin";

  // requirePageStaff exempts paths starting with /admin/mfa from its own MFA redirect.
  const user = await requirePageStaff(`/admin/mfa?next=${encodeURIComponent(next)}`);
  const demo = getEnv().demoMode;
  if (!demo && user.aal === "aal2") redirect(next);

  return (
    <PageContainer narrow className="max-w-md py-10">
      <div className="mb-6 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-gradient text-white shadow-card">
          <ShieldCheck className="size-6" aria-hidden />
        </span>
        <h1 className="mt-3 text-xl font-bold">管理画面の多要素認証</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {user.mfaEnrolled ? "安全のため、認証アプリの確認コードを入力してください。" : "管理画面を利用するには、認証アプリ（TOTP）の登録が必要です。"}
        </p>
      </div>

      {demo ? (
        <div className="rounded-2xl border border-border/80 bg-white p-6 shadow-card">
          <div className="flex items-start gap-3 rounded-xl bg-brand-soft p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <p>
              デモモードでは多要素認証を省略しています。本番環境（DEMO_MODE=false）では、管理者・モデレーターは認証アプリによる確認が必須になります。
            </p>
          </div>
          <Button asChild size="lg" className="mt-5 w-full">
            <Link href={next}>管理画面へ進む</Link>
          </Button>
        </div>
      ) : (
        <MfaPanel next={next} />
      )}

      <form action="/auth/signout" method="post" className="mt-6 text-center">
        <button type="submit" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          別のアカウントでログインする
        </button>
      </form>
    </PageContainer>
  );
}
