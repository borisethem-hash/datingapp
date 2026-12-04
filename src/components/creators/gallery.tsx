"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/** Swipeable image gallery (CSS scroll-snap; no JS needed to swipe) with an image counter. */
export function Gallery({ images, name, overlay }: { images: { id: string; url: string; isAiGenerated: boolean }[]; name: string; overlay?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = images.length;

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  }
  function go(delta: number) {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ left: (index + delta) * el.clientWidth, behavior: "smooth" });
  }

  if (count === 0) {
    return <div className="grid aspect-[4/5] place-items-center bg-brand-soft font-heading text-5xl text-primary/60 md:rounded-3xl font-bold md:aspect-[4/5]">{name.slice(0, 1)}</div>;
  }
  const current = images[Math.min(index, count - 1)];
  return (
    <div className="relative overflow-hidden rounded-none bg-secondary md:rounded-3xl md:shadow-card" aria-roledescription="カルーセル" aria-label={`${name}さんの写真`}>
      <div ref={ref} onScroll={onScroll} className="flex aspect-[4/5] snap-x snap-mandatory overflow-x-auto scrollbar-none" tabIndex={0}>
        {images.map((img, i) => (
          <div key={img.id} className="relative size-full shrink-0 snap-center" aria-roledescription="スライド" aria-label={`${i + 1} / ${count}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- user uploaded images of varying size */}
            <img src={img.url} alt={i === 0 ? `${name}さんのプロフィール画像` : ""} className="size-full object-cover" loading={i === 0 ? "eager" : "lazy"} decoding="async" fetchPriority={i === 0 ? "high" : "auto"} />
          </div>
        ))}
      </div>
      {overlay}
      <span className="absolute right-3 bottom-3 rounded-full bg-black/65 px-2 py-0.5 text-xs font-bold text-white tabular" aria-live="polite">
        {Math.min(index + 1, count)} / {count}
      </span>
      {current?.isAiGenerated && (
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-xs font-bold text-white">
          <Sparkles className="size-3" aria-hidden />
          AI生成画像
        </span>
      )}
      {count > 1 && (
        <>
          <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label="前の写真" className={cn("absolute top-1/2 left-2 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow md:grid", index === 0 && "opacity-0")}>
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" onClick={() => go(1)} disabled={index >= count - 1} aria-label="次の写真" className={cn("absolute top-1/2 right-2 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow md:grid", index >= count - 1 && "opacity-0")}>
            <ChevronRight className="size-5" />
          </button>
        </>
      )}
    </div>
  );
}
