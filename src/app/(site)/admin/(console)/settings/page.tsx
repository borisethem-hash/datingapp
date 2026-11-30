import type { Metadata } from "next";
import { PageTitle } from "@/components/common/page";
import { requirePageStaff } from "@/server/auth/session";
import { getSettings } from "@/server/services/settings";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "サービス設定" };

export default async function AdminSettingsPage() {
  await requirePageStaff("/admin/settings", { adminOnly: true });
  const settings = await getSettings();
  return (
    <>
      <PageTitle title="サービス設定" description="コードを変更せずに、料金・手数料・予約ルール・ブランドなどを変更できます。変更内容は監査ログに記録されます。" />
      <SettingsForm initial={settings} />
    </>
  );
}
