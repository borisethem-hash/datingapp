import "server-only";
import { revalidatePath } from "next/cache";
import { requireApiPermission, type SessionUser } from "@/server/auth/session";
import { Errors } from "@/server/errors";
import { getSettings } from "@/server/services/settings";
import type { Permission } from "@/domain/permissions";

export type CreatorUser = SessionUser & { creatorId: string };

/** Guard for creator Server Actions: throws AppErrors (turned into form messages by runAction). */
export async function requireActionCreator(permission: Permission = "creator:manage_own"): Promise<CreatorUser> {
  const user = await requireApiPermission(permission);
  if (!user.creatorId) throw Errors.forbidden("出品者登録が必要です");
  const settings = await getSettings();
  if (settings.maintenanceMode && !user.roles.includes("admin")) throw Errors.maintenance(settings.maintenanceMessage);
  return user as CreatorUser;
}

/** Refreshes the creator area (all /creator/* pages) and the public profile page(s). */
export function revalidateCreatorArea(...slugs: (string | null | undefined)[]): void {
  revalidatePath("/creator", "layout");
  for (const slug of new Set(slugs.filter(Boolean))) revalidatePath(`/creators/${slug}`);
}
