import Link from "next/link";
import { cn } from "@/lib/utils";

/** Speech bubble with voice bars — the TalkRoom mark. Decorative; the wordmark carries the name. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-9 place-items-center rounded-xl bg-brand-gradient text-white shadow-sm shadow-primary/25", className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="size-[60%]" fill="none">
        <path d="M3.5 11.2C3.5 7 7.3 3.8 12 3.8s8.5 3.2 8.5 7.4-3.8 7.4-8.5 7.4c-1 0-2-.15-2.9-.42L5 20l1.15-3.25C4.5 15.4 3.5 13.4 3.5 11.2Z" fill="currentColor" />
        <g fill="var(--brand)">
          <rect x="7.6" y="9.6" width="1.6" height="3.4" rx=".8" />
          <rect x="10.5" y="7.9" width="1.6" height="6.8" rx=".8" />
          <rect x="13.4" y="8.9" width="1.6" height="4.8" rx=".8" />
          <rect x="16.3" y="10.2" width="1.6" height="2.2" rx=".8" fill="var(--highlight)" />
        </g>
      </svg>
    </span>
  );
}

export function BrandLogo({ name, logoUrl, href = "/" }: { name: string; logoUrl?: string | null; href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 rounded-md text-foreground" aria-label={`${name} ホーム`}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin-configured external logo URL
        <img src={logoUrl} alt="" className="h-8 w-auto" />
      ) : (
        <BrandMark />
      )}
      <span className="font-heading text-lg font-bold tracking-wide">{name}</span>
    </Link>
  );
}
