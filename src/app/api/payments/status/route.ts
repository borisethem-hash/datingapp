import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb, maybeOne } from "@/server/db";
import { Errors } from "@/server/errors";

export const GET = apiRoute(
  { auth: "user", body: z.object({ sessionId: z.uuid() }), rateLimit: { name: "payment-status", limit: 120, windowSeconds: 60 } },
  async ({ user, body }) => {
    const db = await getDb();
    const p = await maybeOne<{ customer_id: string; status: string; authorized_amount: number; captured_amount: number; refunded_amount: number; failure_message: string | null; receipt_number: string | null; mode: string }>(
      db,
      `select customer_id, status, authorized_amount, captured_amount, refunded_amount, failure_message, receipt_number, mode
       from public.payments where call_session_id = $1`,
      [body.sessionId],
    );
    if (!p || p.customer_id !== user!.id) throw Errors.notFound("決済情報が見つかりません");
    const { customer_id: _c, ...rest } = p;
    void _c;
    return rest;
  },
);
