import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { listNotifications, markRead, unreadCount } from "@/server/services/notifications";

export const GET = apiRoute({ auth: "user", rateLimit: { name: "notifications", limit: 60, windowSeconds: 60 } }, async ({ user }) => ({
  unread: await unreadCount(user!.id),
  items: await listNotifications(user!.id, 50),
}));

export const POST = apiRoute(
  {
    auth: "user",
    body: z.object({ action: z.literal("read"), ids: z.union([z.literal("all"), z.array(z.uuid()).max(100)]) }),
    rateLimit: { name: "notifications-read", limit: 60, windowSeconds: 60 },
  },
  async ({ user, body }) => {
    await markRead(user!.id, body.ids);
    return { ok: true };
  },
);
