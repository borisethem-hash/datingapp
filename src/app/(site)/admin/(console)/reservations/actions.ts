"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { cancelReservationByAdmin } from "@/server/services/reservations";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const schema = z.object({ id: z.uuid(), reason: z.string().trim().min(1, "理由を入力してください").max(300, "300文字以内で入力してください") });

export async function cancelReservationAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:payments");
    const v = parseInput(schema, input);
    const { ipHash } = await requestMeta();
    await cancelReservationByAdmin(actor.id, v.id, v.reason, ipHash);
    revalidatePath("/admin/reservations");
  });
}
