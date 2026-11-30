import "server-only";
import webpush from "web-push";
import { getEnv } from "@/server/env";
import { getDb } from "@/server/db";

let configured = false;

function ensureConfigured(): boolean {
  const env = getEnv();
  if (!env.vapidPublicKey || !env.vapidPrivateKey) return false;
  if (!configured) {
    webpush.setVapidDetails(env.vapidSubject ?? `mailto:${env.emailFrom ?? "admin@example.invalid"}`, env.vapidPublicKey, env.vapidPrivateKey);
    configured = true;
  }
  return true;
}

export function isPushConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.vapidPublicKey && env.vapidPrivateKey);
}

/**
 * Web Push to every subscription of a user. Delivery is best effort: browsers / OSes may delay or
 * drop pushes (iOS only delivers to Home-Screen web apps). Expired subscriptions are removed.
 */
export async function sendPush(userId: string, payload: { title: string; body: string; url: string; tag?: string }): Promise<number> {
  if (!ensureConfigured()) return 0;
  const db = await getDb();
  const subs = await db.query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
    "select id, endpoint, p256dh, auth from public.push_subscriptions where user_id = $1",
    [userId],
  );
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 60, urgency: "high" },
        );
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await db.query("delete from public.push_subscriptions where id = $1", [s.id]);
        }
      }
    }),
  );
  return sent;
}
