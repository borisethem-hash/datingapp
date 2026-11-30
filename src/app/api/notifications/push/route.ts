import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { deletePushSubscription, savePushSubscription } from "@/server/services/notifications";

const sub = z.object({
  endpoint: z.url().max(1000).refine((u) => u.startsWith("https://"), "HTTPSのエンドポイントのみ対応しています"),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

export const POST = apiRoute(
  { auth: "user", body: z.object({ subscription: sub }), rateLimit: { name: "push-sub", limit: 10, windowSeconds: 60 } },
  async ({ user, body, req }) => {
    await savePushSubscription(user!.id, body.subscription, req.headers.get("user-agent"));
    return { ok: true };
  },
);

export const DELETE = apiRoute(
  { auth: "user", body: z.object({ endpoint: z.url().max(1000) }), rateLimit: { name: "push-unsub", limit: 10, windowSeconds: 60 } },
  async ({ user, body }) => {
    await deletePushSubscription(user!.id, body.endpoint);
    return { ok: true };
  },
);
