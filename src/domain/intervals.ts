/**
 * Billable connection intervals are rebuilt deterministically from the call event log.
 * Rebuilding (instead of mutating counters) makes the result immune to duplicate, delayed
 * and out-of-order webhooks: the same set of events always yields the same intervals.
 *
 * Billing runs only while BOTH parties are in the room with a published microphone track.
 * Presence is tracked per connection (LiveKit participant SID) so that a reconnect from a
 * second device ("joined" for the new connection before "left" for the old one) is not
 * mistaken for a disconnect.
 */

export type PartyRole = "customer" | "creator";

export type PresenceEventType = "joined" | "left" | "audio_on" | "audio_off" | "end";

export interface PresenceEvent {
  type: PresenceEventType;
  role: PartyRole | null;
  connectionId: string | null;
  at: Date;
}

export interface Interval {
  start: Date;
  end: Date | null;
}

const ORDER: Record<PresenceEventType, number> = { end: 0, left: 1, audio_off: 2, joined: 3, audio_on: 4 };

export function computeIntervals(events: PresenceEvent[]): Interval[] {
  const sorted = [...events].sort((a, b) => a.at.getTime() - b.at.getTime() || ORDER[a.type] - ORDER[b.type]);
  const joined: Record<PartyRole, Set<string>> = { customer: new Set(), creator: new Set() };
  const audio: Record<PartyRole, Set<string>> = { customer: new Set(), creator: new Set() };
  const intervals: Interval[] = [];
  let open: Date | null = null;

  const bothLive = () =>
    joined.customer.size > 0 && joined.creator.size > 0 && audio.customer.size > 0 && audio.creator.size > 0;

  for (const e of sorted) {
    if (e.type === "end") {
      if (open) intervals.push({ start: open, end: e.at });
      open = null;
      break;
    }
    if (!e.role) continue;
    const id = e.connectionId ?? `${e.role}-default`;
    switch (e.type) {
      case "joined":
        joined[e.role].add(id);
        break;
      case "left":
        joined[e.role].delete(id);
        audio[e.role].delete(id);
        break;
      case "audio_on":
        // A published track implies presence (webhooks may arrive out of order).
        joined[e.role].add(id);
        audio[e.role].add(id);
        break;
      case "audio_off":
        audio[e.role].delete(id);
        break;
    }
    const live = bothLive();
    if (live && !open) open = e.at;
    else if (!live && open) {
      intervals.push({ start: open, end: e.at });
      open = null;
    }
  }
  if (open) intervals.push({ start: open, end: null });
  return intervals.filter((i) => i.end === null || i.end.getTime() > i.start.getTime());
}

/** Total connected seconds (floored). Open intervals are measured up to `until`. */
export function connectedSeconds(intervals: Interval[], until: Date): number {
  let ms = 0;
  for (const i of intervals) {
    const end = i.end ?? until;
    const clampedEnd = Math.min(end.getTime(), until.getTime());
    if (clampedEnd > i.start.getTime()) ms += clampedEnd - i.start.getTime();
  }
  return Math.floor(ms / 1000);
}

export function isConnectedNow(intervals: Interval[]): boolean {
  return intervals.some((i) => i.end === null);
}

/** Who is currently present (used for the "reconnecting" state and UI). */
export function presentRoles(events: PresenceEvent[]): Record<PartyRole, boolean> {
  const sorted = [...events].sort((a, b) => a.at.getTime() - b.at.getTime() || ORDER[a.type] - ORDER[b.type]);
  const joined: Record<PartyRole, Set<string>> = { customer: new Set(), creator: new Set() };
  for (const e of sorted) {
    if (e.type === "end") break;
    if (!e.role) continue;
    const id = e.connectionId ?? `${e.role}-default`;
    if (e.type === "joined" || e.type === "audio_on") joined[e.role].add(id);
    if (e.type === "left") joined[e.role].delete(id);
  }
  return { customer: joined.customer.size > 0, creator: joined.creator.size > 0 };
}
