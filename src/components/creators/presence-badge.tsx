import { cn } from "@/lib/utils";

export type PresenceKind = "online" | "offline" | "busy" | "away";

const LABEL: Record<PresenceKind, string> = { online: "オンライン", busy: "通話中", away: "離席中", offline: "オフライン" };
const DOT: Record<PresenceKind, string> = {
  online: "bg-[#1E9E5A]",
  busy: "bg-[#E5484D]",
  away: "bg-highlight",
  offline: "bg-[#9AA4AE]",
};

export function presenceLabel(p: PresenceKind): string {
  return LABEL[p];
}

export function PresenceBadge({ presence, className, solid = false }: { presence: PresenceKind; className?: string; solid?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold",
        solid ? "bg-white/95 text-foreground shadow-sm" : "bg-secondary text-foreground",
        className,
      )}
    >
      <span className={cn("size-2 rounded-full", DOT[presence], presence === "online" && "animate-pulse motion-reduce:animate-none")} aria-hidden />
      {LABEL[presence]}
    </span>
  );
}
