import type { PartyRole, PresenceEventType } from "@/domain/intervals";

/** Voice provider port (LiveKit today). Swappable without touching call / billing logic. */
export interface VoiceParticipant {
  identity: string;
  connectionId: string;
  hasAudio: boolean;
  joinedAt: Date | null;
}

export interface NormalizedVoiceEvent {
  eventId: string;
  roomName: string;
  type: PresenceEventType | "room_started" | "room_finished" | "ignored";
  identity: string | null;
  connectionId: string | null;
  occurredAt: Date;
  raw: Record<string, unknown>;
}

export interface VoiceToken {
  token: string;
  url: string;
  expiresAt: Date;
}

export interface VoiceProvider {
  readonly kind: "livekit" | "demo";
  createRoom(roomName: string, opts: { emptyTimeoutSeconds: number; departureTimeoutSeconds: number }): Promise<void>;
  issueToken(input: { roomName: string; identity: string; displayName: string; ttlSeconds: number }): Promise<VoiceToken>;
  closeRoom(roomName: string): Promise<void>;
  removeParticipant(roomName: string, identity: string): Promise<void>;
  listParticipants(roomName: string): Promise<VoiceParticipant[]>;
  receiveWebhook(rawBody: string, authHeader: string | null): Promise<NormalizedVoiceEvent>;
}

export function identityFor(role: PartyRole, userId: string): string {
  return `${role}:${userId}`;
}

export function parseIdentity(identity: string | null): { role: PartyRole; userId: string } | null {
  if (!identity) return null;
  const [role, userId] = identity.split(":");
  if ((role === "customer" || role === "creator") && userId) return { role, userId };
  return null;
}

export function roomNameFor(sessionId: string): string {
  return `tr_${sessionId}`;
}

export function sessionIdFromRoom(roomName: string): string | null {
  return roomName.startsWith("tr_") ? roomName.slice(3) : null;
}
