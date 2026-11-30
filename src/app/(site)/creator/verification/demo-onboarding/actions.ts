"use server";

import { redirect } from "next/navigation";
import { getEnv } from "@/server/env";
import { runAction } from "@/server/http/action";
import { demoCompleteOnboarding } from "@/server/services/verification";
import type { ActionResult } from "@/lib/schemas";
import { requireActionCreator, revalidateCreatorArea } from "../../_lib/guard";

/** DEMO ONLY: completes the simulated Stripe onboarding. */
export async function completeDemoOnboardingAction(): Promise<ActionResult> {
  if (!getEnv().demoMode) return { ok: false, message: "この操作はデモモードでのみ利用できます" };
  const result = await runAction(async () => {
    const user = await requireActionCreator();
    await demoCompleteOnboarding(user.creatorId);
    revalidateCreatorArea(user.creatorSlug);
  });
  if (!result.ok) return result;
  redirect("/creator/verification?return=1");
}
