import "server-only";
import { AccessToken, RoomServiceClient, ServerError, TrackSource, TrackType, WebhookReceiver } from "livekit-server-sdk";
import { getEnv } from "@/server/env";
import type { NormalizedVoiceEvent, VoiceProvider } from "./types";

function config() {
  const env = getEnv();
  if (!env.livekitUrl || !env.livekitApiKey || !env.livekitApiSecret) throw new Error("LiveKit is not configured");
  return { url: env.livekitUrl, key: env.livekitApiKey, secret: env.livekitApiSecret };
}

function httpUrl(wsUrl: string): string {
  return wsUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
}

let rooms: RoomServiceClient | null = null;
function roomService(): RoomServiceClient {
  const c = config();
  rooms ??= new RoomServiceClient(httpUrl(c.url), c.key, c.secret);
  return rooms;
}

export const livekitVoiceProvider: VoiceProvider = {
  kind: "livekit",
  async createRoom(roomName, opts) {
    await roomService().createRoom({
      name: roomName,
      maxParticipants: 2,
      emptyTimeout: opts.emptyTimeoutSeconds,
      departureTimeout: opts.departureTimeoutSeconds,
    });
  },
  async issueToken({ roomName, identity, displayName, ttlSeconds }) {
    const c = config();
    const at = new AccessToken(c.key, c.secret, { identity, name: displayName, ttl: ttlSeconds });
    at.addGrant({
      room: roomName,
      roomJoin: true,
      roomCreate: false,
      roomAdmin: false,
      roomRecord: false,
      canPublish: true,
      canPublishSources: [TrackSource.MICROPHONE],
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
      hidden: false,
    });
    return { token: await at.toJwt(), url: c.url, expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
  },
  async closeRoom(roomName) {
    try {
      await roomService().deleteRoom(roomName);
    } catch {
      // Room may already be gone.
    }
  },
  async removeParticipant(roomName, identity) {
    try {
      await roomService().removeParticipant(roomName, identity);
    } catch {
      // ignore – participant not present
    }
  },
  async listParticipants(roomName) {
    try {
      const list = await roomService().listParticipants(roomName);
      return list.map((p) => ({
        identity: p.identity,
        connectionId: p.sid,
        // A published (even if muted) microphone track counts as "able to talk".
        hasAudio: p.tracks.some((t) => t.type === TrackType.AUDIO),
        joinedAt: p.joinedAt ? new Date(Number(p.joinedAt) * 1000) : null,
      }));
    } catch (e) {
      // A room that no longer exists really is empty; any other failure (timeout, 5xx) is unknown
      // and must not be reported as "everyone left".
      if (e instanceof ServerError && (e.status === 404 || e.code === "not_found")) return [];
      throw e;
    }
  },
  async receiveWebhook(rawBody, authHeader) {
    const c = config();
    const receiver = new WebhookReceiver(c.key, c.secret);
    // Verifies the JWT signature and the body hash. Throws on invalid signatures.
    const event = await receiver.receive(rawBody, authHeader ?? undefined);
    const createdAtSec = Number(event.createdAt ?? 0);
    const occurredAt = createdAtSec > 0 ? new Date(createdAtSec * 1000) : new Date();
    const participant = event.participant;
    const isAudio = event.track ? event.track.type === TrackType.AUDIO || event.track.source === TrackSource.MICROPHONE : false;
    let type: NormalizedVoiceEvent["type"] = "ignored";
    switch (event.event) {
      case "participant_joined":
        type = "joined";
        break;
      case "participant_left":
      case "participant_connection_aborted":
        type = "left";
        break;
      case "track_published":
        type = isAudio ? "audio_on" : "ignored";
        break;
      case "track_unpublished":
        type = isAudio ? "audio_off" : "ignored";
        break;
      case "room_started":
        type = "room_started";
        break;
      case "room_finished":
        type = "room_finished";
        break;
    }
    return {
      eventId: event.id || `${event.event}:${event.room?.name}:${participant?.sid}:${createdAtSec}`,
      roomName: event.room?.name ?? "",
      type,
      identity: participant?.identity ?? null,
      connectionId: participant?.sid ?? null,
      occurredAt,
      raw: { event: event.event, room: event.room?.name, participant: participant?.identity ?? null },
    };
  },
};
