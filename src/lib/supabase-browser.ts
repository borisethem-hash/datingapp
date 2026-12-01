"use client";

import { useEffect, useRef } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAppConfig } from "@/components/providers/app-config";

let client: SupabaseClient | null = null;

function browserClient(url: string, key: string): SupabaseClient {
  client ??= createBrowserClient(url, key);
  return client;
}

/**
 * Supabase Realtime subscription (RLS applies). Used as an accelerator: callers also poll, so the
 * UI stays correct when Realtime is unavailable (demo mode, blocked WebSockets, background tabs).
 */
export type RealtimeRow = Record<string, unknown>;

export function useRealtime(table: string, filter: string | null, onChange: (row: RealtimeRow) => void, enabled = true): void {
  const { supabaseUrl, supabaseAnonKey } = useAppConfig();
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  }, [onChange]);
  useEffect(() => {
    if (!enabled || !supabaseUrl || !supabaseAnonKey) return;
    const sb = browserClient(supabaseUrl, supabaseAnonKey);
    const channel = sb
      .channel(`rt:${table}:${filter ?? "all"}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table, ...(filter ? { filter } : {}) }, (p) => cb.current((p.new ?? {}) as RealtimeRow))
      .subscribe();
    return () => {
      void sb.removeChannel(channel);
    };
  }, [enabled, supabaseUrl, supabaseAnonKey, table, filter]);
}
