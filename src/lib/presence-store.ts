"use client";

import { useSyncExternalStore } from "react";

export type PresenceValue = "online" | "offline" | "busy" | "away" | "unknown";

let value: PresenceValue = "unknown";
const listeners = new Set<() => void>();

export function setPresenceValue(v: PresenceValue): void {
  if (v === value) return;
  value = v;
  for (const l of listeners) l();
}

export function usePresenceValue(): PresenceValue {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => value,
    () => "unknown" as PresenceValue,
  );
}
