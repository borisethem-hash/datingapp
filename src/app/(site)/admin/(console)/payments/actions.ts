"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { refundPayment } from "@/server/services/payments";
import { rateLimit } from "@/server/services/rate-limit";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";

const refundSchema = z.object({
  paymentId: z.uuid(),
  amount: z.number({ error: "返金額を入力してください" }).int("返金額は整数で入力してください").positive("返金額は1円以上で入力してください"),
  reason: z.string().trim().min(1, "返金理由を入力してください").max(500, "500文字以内で入力してください"),
});

export async function refundPaymentAction(input: unknown): Promise<ActionResult<{ refundId: string }>> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:refunds");
    const v = parseInput(refundSchema, input);
    await rateLimit(`admin-refund:${actor.id}`, 20, 60);
    const { ipHash } = await requestMeta();
    const result = await refundPayment(actor.id, v.paymentId, v.amount, v.reason, ipHash);
    revalidatePath("/admin/payments");
    return result;
  });
}
