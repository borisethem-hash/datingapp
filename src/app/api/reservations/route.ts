import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { requireApiPermission } from "@/server/auth/session";
import { cancelReservation, createReservation, getAvailability, respondToReservation } from "@/server/services/reservations";

export const GET = apiRoute(
  {
    auth: "none",
    body: z.object({
      creatorId: z.uuid(),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      days: z.coerce.number().int().min(1).max(14).default(7),
      duration: z.coerce.number().int().min(5).max(180),
    }),
    rateLimit: { name: "availability", limit: 60, windowSeconds: 60 },
  },
  async ({ body }) => {
    const slots = await getAvailability(body.creatorId, body.from, body.days, body.duration);
    return { slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })) };
  },
);

export const POST = apiRoute(
  {
    auth: "reservation:create",
    body: z.object({
      creatorId: z.uuid(),
      startAt: z.iso.datetime({ offset: true }),
      durationMinutes: z.number().int().min(5).max(180),
      message: z.string().max(500).nullish(),
    }),
    rateLimit: { name: "reservation-create", limit: 10, windowSeconds: 60 },
  },
  async ({ user, body }) => createReservation(user!, body),
);

export const PATCH = apiRoute(
  {
    auth: "user",
    body: z.object({ id: z.uuid(), action: z.enum(["confirm", "reject", "cancel"]), reason: z.string().max(300).nullish() }),
    rateLimit: { name: "reservation-update", limit: 30, windowSeconds: 60 },
  },
  async ({ user, body }) => {
    if (body.action === "cancel") return cancelReservation(user!, body.id, body.reason ?? null);
    const creator = await requireApiPermission("creator:manage_own");
    if (!creator.creatorId) throw Errors.forbidden();
    await respondToReservation({ ...creator, creatorId: creator.creatorId }, body.id, body.action, body.reason ?? undefined);
    return { ok: true };
  },
);
