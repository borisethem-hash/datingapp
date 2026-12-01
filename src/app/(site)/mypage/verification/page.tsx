import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer, PageTitle } from "@/components/common/page";
import { IdentityPanel } from "@/components/identity/identity-panel";
import { requirePageUser } from "@/server/auth/session";
import { getEnv } from "@/server/env";
import { getIdentityState } from "@/server/services/identity";
import { getSettings } from "@/server/services/settings";
import { getOwnProfile } from "@/server/services/users";

export const metadata: Metadata = { title: "本人確認", robots: { index: false } };

export default async function MemberVerificationPage() {
  const user = await requirePageUser("/mypage/verification");
  const [state, profile, settings] = await Promise.all([getIdentityState(user.id), getOwnProfile(user.id), getSettings()]);
  return (
    <PageContainer narrow>
      <PageTitle title="本人確認" back="/mypage" description="本人確認が完了すると、通話相手に「本人確認済み」と表示されます。" />
      <IdentityPanel
        state={state}
        dateOfBirth={profile?.date_of_birth ?? null}
        retentionDays={settings.identityImageRetentionDays}
        demo={getEnv().demoMode}
        purpose={
          settings.requireCustomerIdentity
            ? "通話・予約のご利用には本人確認が必要です。本人確認書類と、書類を持ったご本人の写真を提出してください。"
            : "本人確認は任意です。確認が済むと、出品者が安心して通話を受けられます。"
        }
      />
      <p className="mt-4 text-xs text-muted-foreground">
        詳しくは
        <Link href="/verification-policy" className="mx-0.5 font-medium text-primary underline underline-offset-2">
          本人確認方針
        </Link>
        と
        <Link href="/privacy" className="mx-0.5 font-medium text-primary underline underline-offset-2">
          プライバシーポリシー
        </Link>
        をご確認ください。
      </p>
    </PageContainer>
  );
}
