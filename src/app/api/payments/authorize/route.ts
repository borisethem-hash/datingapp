import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb, maybeOne } from "@/server/db";
import { paymentsSimulated } from "@/server/env";
import { Errors } from "@/server/errors";
import { confirmAuthorization, demoAuthorize } from "@/server/services/calls";

/**
 * Called by the checkout page after the card form completed. The server re-reads the payment
 * from the provider; nothing in the request body can mark a payment as authorised.
 */
export const POST = apiRoute(
  {
    auth: "call:request",
    body: z.object({ sessionId: z.uuid(), demoOutcome: z.enum(["approve", "decline"]).optional() }),
    rateLimit: { name: "payment-authorize", limit: 20, windowSeconds: 60 },
  },
  async ({ user, body }) => {
    if (paymentsSimulated()) return demoAuthorize(user!, body.sessionId, body.demoOutcome ?? "approve");
    const db = await getDb();
    const owner = await maybeOne<{ customer_id: string }>(db, "select customer_id from public.call_sessions where id = $1", [body.sessionId]);
    if (!owner || owner.customer_id !== user!.id) throw Errors.notFound("通話が見つかりません");
    return confirmAuthorization(body.sessionId, "client");
  },
);
