"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PhoneCall } from "lucide-react";
import type { CreatorCard as CreatorCardData } from "@/server/services/creators";
import { CreatorCard } from "./creator-card";
import { api } from "@/lib/api-client";
import { useRealtime } from "@/lib/supabase-browser";

/** "今すぐ話せる人": server-rendered first, then kept fresh by Realtime (if configured) + polling. */
export function OnlineRail({ initial }: { initial: CreatorCardData[] }) {
  const [items, setItems] = useState(initial);
  const refresh = useCallback(async () => {
    try {
      const res = await api<{ items: CreatorCardData[] }>("/api/creators/online");
      setItems(res.items);
    } catch {
      // keep the current list
    }
  }, []);
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 20_000);
    return () => clearInterval(t);
  }, [refresh]);
  const seen = useRef(new Map<string, unknown>(initial.map((c) => [c.id, "online"])));
  useRealtime("creator_status", null, (row) => {
    const id = String(row.creator_id ?? "");
    if (seen.current.get(id) === row.status) return; // heartbeat only
    seen.current.set(id, row.status);
    void refresh();
  });

  if (items.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-primary/25 bg-white p-4 text-sm text-muted-foreground">
        <PhoneCall className="size-5 shrink-0 text-primary" aria-hidden />
        <p>
          現在オンラインの出品者はいません。
          <Link href="/creators?reservable=1" className="font-bold text-primary underline-offset-2 hover:underline">
            予約できる出品者
          </Link>
          をさがしてみましょう。
        </p>
      </div>
    );
  }
  return (
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 scrollbar-none" aria-live="polite">
      {items.map((c) => (
        <li key={c.id} className="w-[42%] shrink-0 snap-start sm:w-[28%] lg:w-[19%]">
          <CreatorCard c={c} compact />
        </li>
      ))}
    </ul>
  );
}
