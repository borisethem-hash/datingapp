import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { OnboardingForm } from "../auth-forms";

export const metadata: Metadata = { title: "ご利用開始の確認", robots: { index: false } };

/** Shown to users who signed up via Google and have not yet accepted the terms / confirmed their age. */
export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.termsAccepted && user.ageConfirmed) redirect("/mypage");
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-2xl font-bold">ご利用開始の確認</h1>
      <p className="mt-1 text-sm text-muted-foreground">サービスを利用するには、利用規約への同意と年齢の確認が必要です。</p>
      <div className="mt-6">
        <OnboardingForm nickname={user.nickname} />
      </div>
    </div>
  );
}
