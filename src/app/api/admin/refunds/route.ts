import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { refundPayment } from "@/server/services/payments";

export const POST = apiRoute(
  {
    auth: "admin:refunds",
    body: z.object({ paymentId: z.uuid(), amount: z.number().int().positive(), reason: z.string().min(1).max(500) }),
    rateLimit: { name: "admin-refund", limit: 20, windowSeconds: 60 },
    allowDuringMaintenance: true,
  },
  async ({ user, body, ipHash }) => refundPayment(user!.id, body.paymentId, body.amount, body.reason, ipHash),
);
