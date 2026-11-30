import { cn } from "@/lib/utils";

/** Avatar with initial fallback. Plain <img> because sources may be user uploads or local SVGs. */
export function UserAvatar({ name, src, className }: { name: string; src: string | null | undefined; className?: string }) {
  const initial = name.trim().slice(0, 1) || "?";
  return (
    <span className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-brand-soft text-sm font-bold text-primary", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- small avatar, already resized server-side
        <img src={src} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
      ) : (
        <span aria-hidden>{initial}</span>
      )}
    </span>
  );
}
