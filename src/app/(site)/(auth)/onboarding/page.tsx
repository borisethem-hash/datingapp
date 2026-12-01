import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { safeNextPath } from "@/lib/schemas";
import { OnboardingForm } from "../auth-forms";
import { AuthShell } from "../auth-shell";

export const metadata: Metadata = { title: "ご利用開始の確認", robots: { index: false } };

/** Shown to users who signed up via Google and have not yet accepted the terms / confirmed their age. */
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : null);
  if (!user) redirect("/login");
  if (user.termsAccepted && user.ageConfirmed) redirect(next);
  return (
    <AuthShell title="ご利用開始の確認" description="サービスを利用するには、利用規約への同意と年齢の確認が必要です。">
      <OnboardingForm nickname={user.nickname} next={next} />
    </AuthShell>
  );
}
