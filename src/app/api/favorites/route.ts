import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { toggleFavorite } from "@/server/services/creators";

export const POST = apiRoute(
  { auth: "favorite:manage", body: z.object({ creatorId: z.uuid() }), rateLimit: { name: "favorite", limit: 60, windowSeconds: 60 } },
  async ({ user, body }) => ({ favorite: await toggleFavorite(user!.id, body.creatorId) }),
);
