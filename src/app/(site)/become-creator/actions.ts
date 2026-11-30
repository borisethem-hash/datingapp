"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { AppError, Errors, isAppError } from "@/server/errors";
import { requestMeta, runAction } from "@/server/http/action";
import { rateLimit } from "@/server/services/rate-limit";
import { getSettings } from "@/server/services/settings";
import { applyAsCreator } from "@/server/services/verification";
import { creatorApplySchema, zodFieldErrors, type ActionResult } from "@/lib/schemas";

export async function applyCreatorAction(input: unknown): Promise<ActionResult> {
  const parsed = creatorApplySchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  const meta = await requestMeta();
  const result = await runAction(async () => {
    const user = await getCurrentUser();
    if (!user) throw Errors.unauthorized();
    if (!user.termsAccepted || !user.ageConfirmed) throw Errors.forbidden("利用規約への同意と年齢確認を先に完了してください");
    if (user.status !== "active") throw Errors.suspended();
    const settings = await getSettings();
    if (settings.maintenanceMode && !user.roles.includes("admin")) throw Errors.maintenance(settings.maintenanceMessage);
    await rateLimit(`creator-apply:${user.id}`, 10, 3600);
    try {
      await applyAsCreator(user, parsed.data, meta);
    } catch (e) {
      if (isAppError(e) && e.status === 409 && e.message.includes("スラッグ")) {
        throw new AppError(e.code, e.message, 409, { fieldErrors: { slug: e.message } });
      }
      throw e;
    }
  });
  if (!result.ok) return result;
  // Roles changed: refresh header / menus everywhere.
  revalidatePath("/", "layout");
  redirect("/creator/dashboard?welcome=1");
}
