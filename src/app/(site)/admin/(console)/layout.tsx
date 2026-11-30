import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { getCurrentUser } from "@/server/auth/session";
import { isStaff } from "@/domain/permissions";

export const metadata: Metadata = {
  title: "管理画面",
  robots: { index: false, follow: false },
};

/**
 * Admin console shell. Access control is enforced by every page (requirePageStaff), because layouts
 * are not re-rendered on client-side navigation. Non-staff visitors only get the bare children,
 * whose guard redirects them.
 */
export default async function AdminConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || !isStaff(user.roles)) return <>{children}</>;
  const isAdmin = user.roles.includes("admin");
  return (
    <div className="mx-auto w-full max-w-7xl md:flex md:gap-6 md:px-4 md:py-6">
      <AdminNav isAdmin={isAdmin} roleLabel={isAdmin ? "管理者" : "モデレーター"} />
      <div className="min-w-0 flex-1 px-4 py-5 md:px-0 md:py-0">{children}</div>
    </div>
  );
}
