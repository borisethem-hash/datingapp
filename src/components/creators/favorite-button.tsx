"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export function FavoriteButton({
  creatorId,
  initial,
  className,
  withLabel = false,
}: {
  creatorId: string;
  initial: boolean;
  className?: string;
  withLabel?: boolean;
}) {
  const [fav, setFav] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    start(async () => {
      try {
        const res = await api<{ favorite: boolean }>("/api/favorites", { body: { creatorId } });
        setFav(res.favorite);
        toast(res.favorite ? "お気に入りに追加しました" : "お気に入りから削除しました");
        router.refresh();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          router.push(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        toast.error(errorMessage(err));
      }
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={fav}
      aria-label={fav ? "お気に入りから削除" : "お気に入りに追加"}
      className={cn(
        "inline-flex items-center justify-center gap-1 rounded-full transition-colors disabled:opacity-60",
        withLabel
          ? cn("h-10 border px-4 text-sm font-bold", fav ? "border-brand/40 bg-brand-soft text-primary" : "border-primary/30 bg-white text-primary hover:bg-brand-soft")
          : "size-9 bg-white/95 shadow-md transition-transform hover:scale-110 active:scale-95",
        className,
      )}
    >
      <Heart className={cn("size-5", fav ? "fill-brand text-brand" : withLabel ? "text-primary" : "text-foreground/60")} aria-hidden />
      {withLabel && (fav ? "お気に入り済み" : "お気に入り")}
    </button>
  );
}
