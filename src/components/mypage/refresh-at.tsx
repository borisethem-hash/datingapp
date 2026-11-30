"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-renders the current server page at the given instant (e.g. when a reservation's join window opens). */
export function RefreshAt({ at }: { at: string | null }) {
  const router = useRouter();
  useEffect(() => {
    if (!at) return;
    const delay = new Date(at).getTime() - Date.now() + 1000;
    // Only schedule near-term refreshes; far-off ones happen naturally on the next visit.
    if (delay <= 0 || delay > 6 * 3600_000) return;
    const t = window.setTimeout(() => router.refresh(), delay);
    return () => window.clearTimeout(t);
  }, [at, router]);
  return null;
}
