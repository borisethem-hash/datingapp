import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlaskConical, Landmark, ScanFace, UserRound } from "lucide-react";
import { PageContainer } from "@/components/common/page";
import { Panel } from "@/components/creator/status";
import { requirePageCreator } from "@/server/auth/session";
import { getEnv } from "@/server/env";
import { DemoCompleteButton } from "./demo-complete-button";

export const metadata: Metadata = { title: "本人確認（デモ）", robots: { index: false, follow: false } };

/** DEMO ONLY: stands in for the hosted Stripe Connect onboarding. Never reachable in production. */
export default async function DemoOnboardingPage() {
  if (!getEnv().demoMode) notFound();
  await requirePageCreator("/creator/verification");

  return (
    <PageContainer narrow>
      <Panel className="overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-highlight/40 bg-highlight-soft px-5 py-3 text-sm font-bold">
          <FlaskConical className="size-4" aria-hidden />
          デモ用の本人確認画面（実際の手続きは行われません）
        </div>
        <div className="p-5">
          <h1 className="text-xl font-bold">本人確認と受取口座の登録</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            本番環境では、この画面の代わりに決済代行会社 Stripe の画面が開き、以下の情報を入力します。デモでは入力を省略して完了できます。
          </p>
          <ul className="mt-4 grid gap-2 text-sm">
            {[
              { icon: UserRound, label: "氏名・住所・生年月日・電話番号" },
              { icon: ScanFace, label: "本人確認書類（運転免許証・マイナンバーカードなど）" },
              { icon: Landmark, label: "報酬を受け取る銀行口座" },
            ].map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 rounded-xl bg-secondary p-3">
                <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                {label}
              </li>
            ))}
          </ul>
          <div className="mt-6 grid gap-3">
            <DemoCompleteButton />
            <Link href="/creator/verification" className="text-center text-sm text-muted-foreground hover:text-foreground">
              あとで手続きする
            </Link>
          </div>
        </div>
      </Panel>
    </PageContainer>
  );
}
