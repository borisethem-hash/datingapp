import type { Metadata } from "next";
import { CreatorNav } from "@/components/creator/creator-nav";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Every /creator/* page is guarded individually with requirePageCreator(); this only adds the shared sub-navigation. */
export default function CreatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <CreatorNav />
      {children}
    </>
  );
}
