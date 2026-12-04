import Link from "next/link";
import { cn } from "@/lib/utils";

/** Speech bubble with a heart — the TalkRoom mark. Decorative; the wordmark carries the name. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-9 place-items-center rounded-xl bg-brand-gradient text-white shadow-sm shadow-primary/30", className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="size-[64%]" fill="none">
        <path d="M3.5 11.2C3.5 7 7.3 3.8 12 3.8s8.5 3.2 8.5 7.4-3.8 7.4-8.5 7.4c-1 0-2-.15-2.9-.42L5 20l1.15-3.25C4.5 15.4 3.5 13.4 3.5 11.2Z" fill="currentColor" />
        <path d="M12 15.1c-2-1.5-3.9-3-3.9-4.75a2 2 0 0 1 3.9-.62 2 2 0 0 1 3.9.62c0 1.75-1.9 3.25-3.9 4.75Z" fill="var(--brand)" />
      </svg>
    </span>
  );
}

export function BrandLogo({ name, logoUrl, href = "/" }: { name: string; logoUrl?: string | null; href?: string }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-2 rounded-md text-foreground" aria-label={`${name} ホーム`}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin-configured external logo URL
        <img src={logoUrl} alt="" className="h-8 w-auto" />
      ) : (
        <BrandMark />
      )}
      <span className="text-gradient font-heading text-xl font-bold tracking-wide">{name}</span>
    </Link>
  );
}
