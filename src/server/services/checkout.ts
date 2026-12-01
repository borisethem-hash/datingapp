import "server-only";
import { getDb, maybeOne } from "@/server/db";
import { maxMinuteOptions } from "@/domain/pricing";
import { getCreatorPublicById } from "./creators";
import { getPresence } from "./presence";
import { getSettings } from "./settings";
import { maxMinutesAllowed } from "./calls";
import { reservationJoinState } from "./reservations";
import { isBlockedEitherWay } from "./blocks";
import { missingCallService, payoutAccountReady } from "./readiness";

export async function getCheckoutInfo(creatorId: string, userId: string, reservationId: string | null) {
  const settings = await getSettings();
  const creator = await getCreatorPublicById(creatorId);
  if (!creator) return null;
  const isPublic = creator.status === "approved" && creator.verification_status === "verified" && creator.account_status === "active";
  const db = await getDb();
  const presence = await getPresence(creatorId, userId);
  let price = creator.price_per_minute;
  let cap = settings.maxCallMinutes;
  let reservation: { id: string; startAt: Date; endAt: Date; duration: number; joinState: "open" | "not_yet" | "closed" } | null = null;
  if (reservationId) {
    const r = await maybeOne<{ id: string; customer_id: string; creator_id: string; status: string; start_at: Date; end_at: Date; price_per_minute: number; duration_minutes: number }>(
      db,
      "select * from public.reservations where id = $1",
      [reservationId],
    );
    if (r && r.customer_id === userId && r.creator_id === creatorId) {
      price = r.price_per_minute;
      cap = Math.min(r.duration_minutes, Math.max(1, Math.ceil((r.end_at.getTime() - Date.now()) / 60000)));
      reservation = { id: r.id, startAt: r.start_at, endAt: r.end_at, duration: r.duration_minutes, joinState: reservationJoinState(r, settings.reservationJoinWindowMinutes) };
    }
  }
  const allowed = Math.min(cap, await maxMinutesAllowed(db, creatorId, settings, reservation?.id ?? null));
  const options = reservation ? [allowed].filter((m) => m > 0) : maxMinuteOptions(allowed);
  return {
    creator: { id: creator.id, slug: creator.slug, displayName: creator.display_name, imageUrl: creator.image_url, isDemo: creator.is_demo },
    isPublic,
    isSelf: creator.user_id === userId,
    presence,
    price,
    options,
    reservation,
    paymentsEnabled: settings.paymentsEnabled,
    missingService: missingCallService(),
    accountReady: await payoutAccountReady(db, creator.id),
    blocked: await isBlockedEitherWay(db, userId, creator.user_id),
    identityRequired: settings.requireCustomerIdentity,
    limitWarningSeconds: settings.limitWarningSeconds,
    ringTimeoutSeconds: settings.ringTimeoutSeconds,
  };
}
