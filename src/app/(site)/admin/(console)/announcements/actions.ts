"use server";

import { revalidatePath } from "next/cache";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { createAnnouncement } from "@/server/services/admin";
import { rateLimit } from "@/server/services/rate-limit";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";
import { announcementSchema } from "./schema";

export async function createAnnouncementAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:settings");
    const v = parseInput(announcementSchema, input);
    await rateLimit(`admin-announce:${actor.id}`, 10, 3600);
    const { ipHash } = await requestMeta();
    const id = await createAnnouncement(actor.id, v, ipHash);
    revalidatePath("/admin/announcements");
    return { id };
  });
}
