import "server-only";
import { getDb, maybeOne } from "@/server/db";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";
import { loadSessionUser, type SessionUser } from "@/server/auth/session";
import { AUTOPILOT_HEARTBEAT, DEMO_BOT_EMAIL } from "./seed";

/**
 * DEMO ONLY – "疑似着信 / 疑似通話".
 * Demo creators that nobody is logged in as are driven by an autopilot that answers calls and
 * "joins" the room; a bot customer can place a simulated incoming call to a logged-in creator.
 * Everything still flows through the real call / billing / ledger code paths.
 */
const AUTOPILOT_CUTOFF = new Date(AUTOPILOT_HEARTBEAT).getTime() - 86400000;
const BOT_TALK_SECONDS = 150;

export function isBotConnection(connectionId: string | null): boolean {
  return Boolean(connectionId?.startsWith("demo-bot"));
}

async function botUserId(): Promise<string | null> {
  const db = await getDb();
  const row = await maybeOne<{ id: string }>(db, "select id from auth.users where email = $1", [DEMO_BOT_EMAIL]);
  return row?.id ?? null;
}

export async function runDemoAutopilot(sessionId: string): Promise<void> {
  if (!getEnv().demoMode) return;
  const db = await getDb();
  const s = await maybeOne<{
    id: string;
    status: string;
    customer_id: string;
    creator_user_id: string;
    updated_at: Date;
    heartbeat: Date | null;
    started_at: Date | null;
  }>(
    db,
    `select s.id, s.status, s.customer_id, s.creator_user_id, s.updated_at, s.started_at, cs.last_heartbeat_at as heartbeat
     from public.call_sessions s left join public.creator_status cs on cs.creator_id = s.creator_id where s.id = $1`,
    [sessionId],
  );
  if (!s) return;
  const creatorAuto = (s.heartbeat?.getTime() ?? 0) > AUTOPILOT_CUTOFF;
  const bot = await botUserId();
  const customerBot = bot !== null && s.customer_id === bot;
  if (!creatorAuto && !customerBot) return;
  const calls = await import("@/server/services/calls");

  if (s.status === "ringing" && creatorAuto && Date.now() - s.updated_at.getTime() > 3000) {
    await calls.acceptCall({ id: s.creator_user_id } as SessionUser, sessionId);
  }
  const cur = await maybeOne<{ status: string; started_at: Date | null }>(db, "select status, started_at from public.call_sessions where id = $1", [sessionId]);
  if (!cur) return;
  if (["accepted", "connecting", "active", "reconnecting"].includes(cur.status)) {
    const joins: { role: "customer" | "creator"; userId: string }[] = [];
    if (creatorAuto) joins.push({ role: "creator", userId: s.creator_user_id });
    if (customerBot) joins.push({ role: "customer", userId: s.customer_id });
    for (const j of joins) {
      const connectionId = `demo-bot-${j.role}`;
      await calls.recordVoiceEvent({
        sessionId,
        type: "audio_on",
        identity: `${j.role}:${j.userId}`,
        connectionId,
        occurredAt: new Date(),
        source: "demo",
        externalId: `demo:bot:${j.role}:join`,
      });
    }
  }
  if (customerBot && cur.status === "active" && cur.started_at && Date.now() - cur.started_at.getTime() > BOT_TALK_SECONDS * 1000) {
    await calls.terminateSession(sessionId, { reason: "customer_ended", actorId: s.customer_id });
  }
}

/** Creator dashboard button: a bot customer places a call to the logged-in (online) creator. */
export async function simulateIncomingCall(creator: SessionUser & { creatorId: string }): Promise<string> {
  if (!getEnv().demoMode) throw Errors.forbidden();
  const id = await botUserId();
  if (!id) throw Errors.notFound("デモ用の自動応答アカウントが見つかりません");
  const bot = await loadSessionUser(id);
  if (!bot) throw Errors.notFound("デモ用の自動応答アカウントが見つかりません");
  const calls = await import("@/server/services/calls");
  const result = await calls.requestCall({ ...bot, aal: null, mfaEnrolled: false }, { creatorId: creator.creatorId, maxMinutes: 10 });
  await calls.demoAuthorize({ ...bot, aal: null, mfaEnrolled: false }, result.sessionId, "approve");
  return result.sessionId;
}
