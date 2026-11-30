"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth/session";
import { runAction } from "@/server/http/action";
import { Errors } from "@/server/errors";
import { getOwnProfile } from "@/server/services/users";
import {
  NOTIFICATION_TYPES,
  updateNotificationPrefs,
  type NotificationPrefs,
  type NotificationType,
} from "@/server/services/notifications";
import type { ActionResult } from "@/lib/schemas";

const prefsInput = z.record(z.string().max(40), z.object({ email: z.boolean(), push: z.boolean() }));

/** Saves e-mail / push preferences. Types not submitted (e.g. creator-only ones hidden from members) keep their stored value. */
export async function saveNotificationPrefsAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const user = await getCurrentUser();
    if (!user) throw Errors.unauthorized();
    if (user.status === "banned" || user.status === "deleted") throw Errors.forbidden();
    const parsed = prefsInput.safeParse(input);
    if (!parsed.success) throw Errors.invalid("通知設定の内容が正しくありません");

    const profile = await getOwnProfile(user.id);
    const merged: NotificationPrefs = { ...((profile?.notification_prefs ?? {}) as NotificationPrefs) };
    for (const [key, value] of Object.entries(parsed.data)) {
      if (Object.prototype.hasOwnProperty.call(NOTIFICATION_TYPES, key)) merged[key as NotificationType] = value;
    }
    await updateNotificationPrefs(user.id, merged);
    revalidatePath("/mypage/notifications");
  });
}
