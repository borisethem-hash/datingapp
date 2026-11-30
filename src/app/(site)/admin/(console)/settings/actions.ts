"use server";

import { revalidatePath } from "next/cache";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { Errors } from "@/server/errors";
import { updateSettings } from "@/server/services/settings";
import { settingsSchema, type PlatformSettings } from "@/domain/settings";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

export async function updateSettingsAction(input: unknown): Promise<ActionResult<PlatformSettings>> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:settings");
    const v = parseInput(settingsSchema, input);
    // The logo is rendered as an <img> on every page: only allow web URLs.
    if (v.logoUrl && !/^https?:\/\//i.test(v.logoUrl)) {
      throw Errors.invalid("ロゴ画像のURLは http:// または https:// で始まる必要があります", { fieldErrors: { logoUrl: "http:// または https:// で始まるURLを入力してください" } });
    }
    const { ipHash } = await requestMeta();
    const saved = await updateSettings(actor.id, v, ipHash);
    // Settings affect every page (brand colours in the root layout, fees, maintenance mode…).
    revalidatePath("/", "layout");
    return saved;
  });
}
