import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { requestCall } from "@/server/services/calls";

const schema = z.object({
  creatorId: z.uuid(),
  maxMinutes: z.number().int().min(1).max(180),
  reservationId: z.uuid().nullish(),
  savedCardId: z.string().max(100).nullish(),
  saveCard: z.boolean().optional(),
  attribution: z
    .object({
      utmSource: z.string().max(100).nullish(),
      utmMedium: z.string().max(100).nullish(),
      utmCampaign: z.string().max(100).nullish(),
      referrerHost: z.string().max(200).nullish(),
    })
    .optional(),
});

export const POST = apiRoute(
  { auth: "call:request", body: schema, rateLimit: { name: "call-request", limit: 10, windowSeconds: 60 } },
  async ({ user, body }) => requestCall(user!, body),
);
