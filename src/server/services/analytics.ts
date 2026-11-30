import "server-only";
import { getDb } from "@/server/db";

export type AnalyticsEventType =
  | "profile_view"
  | "checkout_start"
  | "payment_authorized"
  | "call_connected"
  | "call_completed"
  | "booking_created"
  | "share_click"
  | "signup";

export interface AnalyticsInput {
  eventType: AnalyticsEventType;
  creatorId?: string | null;
  userId?: string | null;
  visitorId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  referrerHost?: string | null;
  path?: string | null;
}

const clip = (v: string | null | undefined, n: number) => (v ? v.slice(0, n) : null);

/** Best-effort analytics write; never breaks the business flow. No personal data beyond ids. */
export async function recordAnalytics(e: AnalyticsInput): Promise<void> {
  try {
    const db = await getDb();
    await db.query(
      `insert into public.analytics_events (event_type, creator_id, user_id, visitor_id, utm_source, utm_medium, utm_campaign, referrer_host, path)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        e.eventType,
        e.creatorId ?? null,
        e.userId ?? null,
        clip(e.visitorId, 64),
        clip(e.utmSource, 100),
        clip(e.utmMedium, 100),
        clip(e.utmCampaign, 100),
        clip(e.referrerHost, 200),
        clip(e.path, 300),
      ],
    );
  } catch (err) {
    console.warn("[analytics] write failed", err instanceof Error ? err.message : "unknown");
  }
}
