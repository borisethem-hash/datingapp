"use server";

import { redirect } from "next/navigation";
import { getEnv } from "@/server/env";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/server/demo/seed";

/** DEMO ONLY: one-tap login as a prepared fictional account. */
export async function demoQuickLogin(role: keyof typeof DEMO_ACCOUNTS): Promise<void> {
  if (!getEnv().demoMode) throw new Error("not available");
  const { demoSignIn } = await import("@/server/auth/demo");
  await demoSignIn(DEMO_ACCOUNTS[role], DEMO_PASSWORD);
  redirect(role === "creator" ? "/creator/dashboard" : role === "admin" || role === "moderator" ? "/admin" : "/mypage");
}
