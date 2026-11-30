"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PresenceBadge, type PresenceKind } from "./presence-badge";
import { api } from "@/lib/api-client";
import { perMinute } from "@/lib/format";

interface Props {
  creatorId: string;
  price: number;
  initialPresence: PresenceKind;
  reservable: boolean;
  purchasable: boolean;
  isOwner: boolean;
  maxCallMinutes: number;
}

function Actions({ presence, p }: { presence: PresenceKind; p: Props }) {
  if (p.isOwner) {
    return (
      <Button asChild size="lg" variant="outline" className="w-full">
        <Link href="/creator/profile">プロフィールを編集する</Link>
      </Button>
    );
  }
  if (!p.purchasable) {
    return (
      <Button size="lg" disabled className="w-full">
        現在は購入できません
      </Button>
    );
  }
  if (presence === "online") {
    return (
      <Button asChild size="lg" className="w-full">
        <Link href={`/checkout/${p.creatorId}`}>
          <Phone aria-hidden />
          今すぐ通話する
        </Link>
      </Button>
    );
  }
  return (
    <div className="flex w-full gap-2">
      {presence === "busy" && (
        <Button size="lg" disabled variant="secondary" className="flex-1">
          <PhoneOff aria-hidden />
          現在通話中
        </Button>
      )}
      {p.reservable ? (
        <Button asChild size="lg" className="flex-1" variant={presence === "busy" ? "outline" : "default"}>
          <Link href={`/booking/${p.creatorId}`}>
            <CalendarDays aria-hidden />
            通話を予約する
          </Link>
        </Button>
      ) : (
        presence !== "busy" && (
          <Button size="lg" disabled className="flex-1">
            現在受付停止中
          </Button>
        )
      )}
    </div>
  );
}

/** Price + call / booking buttons. Fixed to the bottom on phones, sticky side card on desktop. */
export function ProfileCta(p: Props) {
  const [presence, setPresence] = useState<PresenceKind>(p.initialPresence);
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await api<{ presence: PresenceKind }>(`/api/creators/presence?creatorId=${p.creatorId}`);
        setPresence(res.presence);
      } catch {
        // keep last known state
      }
    }, 15_000);
    return () => clearInterval(t);
  }, [p.creatorId]);

  return (
    <>
      {/* Desktop card */}
      <div className="hidden rounded-lg border bg-white p-4 md:block">
        <div className="flex items-center justify-between">
          <PresenceBadge presence={presence} />
          <p className="text-xs text-muted-foreground">最大{p.maxCallMinutes}分</p>
        </div>
        <p className="mt-3 text-2xl font-bold text-primary tabular">{perMinute(p.price)}</p>
        <p className="mt-1 text-xs text-muted-foreground">双方がつながってから課金・1分未満は切り上げ</p>
        <div className="mt-4">
          <Actions presence={presence} p={p} />
        </div>
      </div>
      {/* Mobile fixed bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgba(0,0,0,0.06)] md:hidden">
        <div className="flex items-center gap-3">
          <div className="shrink-0">
            <p className="text-[11px] text-muted-foreground">1分あたり</p>
            <p className="text-lg leading-tight font-bold text-primary tabular">{p.price.toLocaleString("ja-JP")}円</p>
          </div>
          <div className="min-w-0 flex-1">
            <Actions presence={presence} p={p} />
          </div>
        </div>
      </div>
    </>
  );
}
