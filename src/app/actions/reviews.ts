"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/server/auth/session";
import { createReview } from "@/server/services/reviews";
import { runAction } from "@/server/http/action";
import { Errors } from "@/server/errors";
import { hasPermission } from "@/domain/permissions";
import type { ActionResult } from "@/lib/schemas";

export async function submitReviewAction(sessionId: string, rating: number, body: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await getCurrentUser();
    if (!user) throw Errors.unauthorized();
    if (!hasPermission(user.roles, "review:create", user.status)) throw Errors.forbidden();
    if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/.test(sessionId)) throw Errors.invalid("通話が見つかりません");
    await createReview(user, sessionId, Number(rating), typeof body === "string" ? body : null);
    revalidatePath(`/call/${sessionId}/summary`);
  });
}
