import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function RatingInline({ avg, count, className }: { avg: number; count: number; className?: string }) {
  if (count === 0) return <span className={cn("text-xs text-muted-foreground", className)}>レビューなし</span>;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs", className)}>
      <Star className="size-3.5 fill-highlight text-highlight" aria-hidden />
      <span className="font-bold tabular">{avg.toFixed(1)}</span>
      <span className="text-muted-foreground">（{count}件）</span>
      <span className="sr-only">平均評価 {avg.toFixed(1)}、レビュー{count}件</span>
    </span>
  );
}

export function Stars({ value, size = "size-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex" aria-label={`評価 ${value} / 5`} role="img">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(size, i <= Math.round(value) ? "fill-highlight text-highlight" : "fill-muted text-muted-foreground/40")} aria-hidden />
      ))}
    </span>
  );
}
