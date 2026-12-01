"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api-client";
import { useRealtime } from "@/lib/supabase-browser";
import { PresenceBadge, type PresenceKind } from "./presence-badge";

/**
 * Live online / offline state for every badge on the page. All badges share one poller (one request
 * for up to 60 creators), accelerated by Supabase Realtime where available. Polling is what makes
 * "offline" reliable: a closed browser sends no event, its heartbeat simply becomes stale.
 */
const POLL_MS = 15_000;
const MIN_GAP_MS = 2_000;
const MAX_IDS = 60;

const values = new Map<string, PresenceKind>();
const watchers = new Map<string, number>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let soon: ReturnType<typeof setTimeout> | null = null;
let lastFetch = 0;
let loading = false;

function emit(): void {
  for (const l of listeners) l();
}

async function refresh(): Promise<void> {
  if (loading || typeof document === "undefined" || document.visibilityState !== "visible") return;
  const ids = [...watchers.keys()];
  if (ids.length === 0) return;
  loading = true;
  lastFetch = Date.now();
  try {
    let changed = false;
    for (let i = 0; i < ids.length; i += MAX_IDS) {
      const part = ids.slice(i, i + MAX_IDS);
      const res = await api<{ presences: Record<string, PresenceKind> }>(`/api/creators/presence?ids=${part.join(",")}`);
      for (const id of part) {
        const next = res.presences[id];
        if (next && values.get(id) !== next) {
          values.set(id, next);
          changed = true;
        }
      }
    }
    if (changed) emit();
  } catch {
    // keep the last known state
  } finally {
    loading = false;
  }
}

/** Refreshes shortly, merging bursts of Realtime events into one request. */
function refreshSoon(): void {
  if (soon) return;
  soon = setTimeout(
    () => {
      soon = null;
      void refresh();
    },
    Math.max(200, MIN_GAP_MS - (Date.now() - lastFetch)),
  );
}

function onVisible(): void {
  if (document.visibilityState === "visible") refreshSoon();
}

function watch(id: string): () => void {
  watchers.set(id, (watchers.get(id) ?? 0) + 1);
  if (!timer) {
    timer = setInterval(() => void refresh(), POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    const n = (watchers.get(id) ?? 1) - 1;
    if (n > 0) watchers.set(id, n);
    else {
      watchers.delete(id);
      // The next page's server-rendered value is fresher than anything kept from this one.
      values.delete(id);
    }
    if (watchers.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
      document.removeEventListener("visibilitychange", onVisible);
    }
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Current presence of one creator; starts with the server-rendered value. */
export function useLivePresence(creatorId: string, initial: PresenceKind): PresenceKind {
  const value = useSyncExternalStore(
    subscribe,
    () => values.get(creatorId) ?? initial,
    () => initial,
  );
  useEffect(() => watch(creatorId), [creatorId]);
  return value;
}

export function LivePresenceBadge({ creatorId, initial, className, solid }: { creatorId: string; initial: PresenceKind; className?: string; solid?: boolean }) {
  const presence = useLivePresence(creatorId, initial);
  return <PresenceBadge presence={presence} className={className} solid={solid} />;
}

/** Mount once per page with badges: pushes availability changes instead of waiting for the next poll. */
export function PresenceRealtime() {
  useRealtime("creator_status", null, (row) => {
    const id = typeof row.creator_id === "string" ? row.creator_id : null;
    // Heartbeats update the same row every few seconds; only a change of state matters.
    if (id && (!watchers.has(id) || values.get(id) === row.status)) return;
    refreshSoon();
  });
  return null;
}
