import "server-only";
import { createHmac } from "node:crypto";
import type { VoiceProvider } from "./types";

/**
 * DEMO voice provider ("疑似通話"). No audio is transmitted. The demo call screen reports
 * join / leave / heartbeat events to /api/calls/demo-event, which the server records exactly
 * like LiveKit webhooks (source='demo'), so billing, reconnection and timeouts can be exercised.
 */
const secret = () => process.env.CRON_SECRET ?? "talkroom-demo-voice";

export function signDemoVoiceToken(roomName: string, identity: string, exp: number): string {
  const payload = `${roomName}|${identity}|${exp}`;
  const sig = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${Buffer.from(payload).toString("base64url")}.${sig}`;
}

export function verifyDemoVoiceToken(token: string): { roomName: string; identity: string } | null {
  const [p, sig] = token.split(".");
  if (!p || !sig) return null;
  const payload = Buffer.from(p, "base64url").toString();
  const expected = createHmac("sha256", secret()).update(payload).digest("base64url");
  if (expected !== sig) return null;
  const [roomName, identity, exp] = payload.split("|");
  if (!roomName || !identity || Number(exp) < Date.now()) return null;
  return { roomName, identity };
}

export const demoVoiceProvider: VoiceProvider = {
  kind: "demo",
  async createRoom() {},
  async issueToken({ roomName, identity, ttlSeconds }) {
    const exp = Date.now() + ttlSeconds * 1000;
    return { token: signDemoVoiceToken(roomName, identity, exp), url: "demo://voice", expiresAt: new Date(exp) };
  },
  async closeRoom() {},
  async removeParticipant() {},
  async listParticipants() {
    return [];
  },
  async receiveWebhook() {
    throw new Error("Demo voice provider has no webhooks");
  },
};
