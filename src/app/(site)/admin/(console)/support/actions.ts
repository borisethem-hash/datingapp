"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { updateSupportTicket } from "@/server/services/admin";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const ticketSchema = z.object({
  ticketId: z.uuid(),
  status: z.enum(["open", "in_progress", "closed"]),
  note: z.string().trim().max(2000, "2000文字以内で入力してください").nullish(),
});

/** Support tickets are handled by all staff (moderators included). */
export async function updateTicketAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("moderation:reports");
    const v = parseInput(ticketSchema, input);
    const { ipHash } = await requestMeta();
    await updateSupportTicket(actor.id, v.ticketId, v.status, v.note || null, ipHash);
    revalidatePath("/admin/support");
  });
}
