import { SiteHeader, TopNotice } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { BottomNav } from "@/components/layout/bottom-nav";
import { DemoBanner } from "@/components/layout/demo-banner";
import { CreatorCallListener } from "@/components/calls/creator-call-listener";
import { getCurrentUser } from "@/server/auth/session";
import { getSettings } from "@/server/services/settings";
import { unreadCount } from "@/server/services/notifications";
import { getEnv } from "@/server/env";
import { Wrench } from "lucide-react";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [user, settings] = await Promise.all([getCurrentUser(), getSettings()]);
  const unread = user ? await unreadCount(user.id) : 0;
  const demo = getEnv().demoMode;
  const blocked = settings.maintenanceMode && !user?.roles.includes("admin");
  return (
    <div className="flex min-h-dvh flex-col">
      {demo && <DemoBanner />}
      <TopNotice />
      <SiteHeader user={user} unread={unread} serviceName={settings.serviceName} logoUrl={settings.logoUrl} />
      {blocked ? (
        <main className="mx-auto grid w-full max-w-md flex-1 place-items-center px-4 py-16 text-center">
          <div>
            <Wrench className="mx-auto size-10 text-muted-foreground" aria-hidden />
            <h1 className="mt-4 text-xl font-bold">メンテナンス中</h1>
            <p className="mt-2 text-sm text-muted-foreground">{settings.maintenanceMessage}</p>
          </div>
        </main>
      ) : (
        <main id="main" className="flex-1 pb-bottom-nav md:pb-0">
          {children}
        </main>
      )}
      <SiteFooter serviceName={settings.serviceName} />
      <BottomNav />
      {user?.creatorId && user.creatorStatus === "approved" && <CreatorCallListener />}
    </div>
  );
}
