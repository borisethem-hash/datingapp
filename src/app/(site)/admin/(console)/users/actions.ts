"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { getDb } from "@/server/db";
import { Errors } from "@/server/errors";
import { setRole } from "@/server/services/admin";
import { moderateUser } from "@/server/services/reports";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const roleSchema = z.object({
  userId: z.uuid(),
  role: z.enum(["moderator", "admin"]),
  grant: z.boolean(),
});

export async function setRoleAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:users");
    const v = parseInput(roleSchema, input);
    const { ipHash } = await requestMeta();
    await setRole(actor.id, v.userId, v.role, v.grant, ipHash);
    revalidatePath(`/admin/users/${v.userId}`);
    revalidatePath("/admin/users");
  });
}

const moderationSchema = z
  .object({
    userId: z.uuid(),
    action: z.enum(["warning", "suspend", "ban", "hide_profile", "unhide_profile", "restore"]),
    reason: z.string().trim().min(1, "理由を入力してください").max(1000, "1000文字以内で入力してください"),
    days: z.number().int().min(1, "1日以上で指定してください").max(365, "365日以内で指定してください").nullish(),
    reportId: z.uuid().nullish(),
  })
  .refine((v) => v.action !== "suspend" || typeof v.days === "number", { path: ["days"], message: "停止日数を入力してください" });

export async function moderateUserAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:suspend");
    const v = parseInput(moderationSchema, input);
    // Moderators must not be able to lock out administrators (or each other).
    if (!actor.roles.includes("admin")) {
      const db = await getDb();
      const staff = await db.query<{ role: string }>("select role from public.user_roles where user_id = $1 and role in ('admin','moderator')", [v.userId]);
      if (staff.length > 0) throw Errors.forbidden("管理者・モデレーターへの措置は管理者のみ行えます");
    }
    const { ipHash } = await requestMeta();
    await moderateUser(actor.id, v.userId, v.action, v.reason, {
      days: v.action === "suspend" ? (v.days ?? 7) : undefined,
      reportId: v.reportId ?? null,
      ipHash,
    });
    revalidatePath(`/admin/users/${v.userId}`);
    revalidatePath("/admin/users");
    if (v.reportId) revalidatePath("/admin/reports");
  });
}
