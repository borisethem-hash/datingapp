import Link from "next/link";
import { BadgeCheck, Phone } from "lucide-react";
import type { CreatorCard as CreatorCardData } from "@/server/services/creators";
import { LivePresenceBadge } from "./live-presence";
import { RatingInline } from "./rating";
import { FavoriteButton } from "./favorite-button";
import { perMinute } from "@/lib/format";

/**
 * Photo-first profile card in the style of Japanese matching sites: name, verification and price sit on
 * the photo, presence top-left, favourite (heart) top-right. The whole card links to the profile.
 */
export function CreatorCard({ c, compact = false, ribbon }: { c: CreatorCardData; compact?: boolean; ribbon?: string }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-border/80 transition duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative aspect-[4/5] overflow-hidden bg-secondary">
        {c.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user images (Supabase Storage / demo SVG), sizes vary
          <img src={c.imageUrl} alt="" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" loading="lazy" decoding="async" />
        ) : (
          <div className="grid size-full place-items-center bg-brand-soft font-heading text-5xl font-bold text-primary/60">{c.displayName.slice(0, 1)}</div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-black/65 via-black/20 to-transparent" aria-hidden />
        <div className="absolute top-2 left-2 flex flex-col items-start gap-1">
          <LivePresenceBadge creatorId={c.id} initial={c.presence} solid />
          {ribbon && <span className="rounded-full bg-cta px-2 text-[10px] leading-5 font-bold tracking-wider text-white shadow-sm">{ribbon}</span>}
          {c.isDemo && <span className="rounded-full bg-black/70 px-2 text-[10px] leading-5 font-bold text-white">DEMO</span>}
        </div>
        <div className="absolute inset-x-0 bottom-0 p-2.5 text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">
          <h3 className="flex items-center gap-1 text-[15px] leading-tight font-bold">
            <span className="truncate">{c.displayName}</span>
            {c.verified && <BadgeCheck className="size-4 shrink-0 fill-brand text-white" role="img" aria-label="本人確認済み" />}
          </h3>
          <p className="mt-0.5 flex items-center gap-1 text-xs font-bold tabular">
            <Phone className="size-3" aria-hidden />
            {perMinute(c.pricePerMinute)}
          </p>
        </div>
      </div>
      <Link href={`/creators/${c.slug}`} className="absolute inset-0 rounded-2xl" aria-label={`${c.displayName}さんのプロフィール`} />
      {/* Above the card link so that the heart toggles instead of navigating. */}
      <FavoriteButton creatorId={c.id} initial={c.isFavorite} className="absolute top-2 right-2 z-10" />
      {compact ? (
        <div className="px-2.5 py-2">
          <RatingInline avg={c.ratingAvg} count={c.ratingCount} />
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-1.5 p-3">
          {c.catchphrase && <p className="line-clamp-2 text-xs leading-relaxed font-medium [word-break:auto-phrase]">{c.catchphrase}</p>}
          {c.categories.length > 0 && (
            <ul className="flex flex-wrap gap-1" aria-label="カテゴリー">
              {c.categories.slice(0, 2).map((cat) => (
                <li key={cat.slug} className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-primary">
                  #{cat.name}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-auto flex items-center justify-between gap-2 pt-1">
            <RatingInline avg={c.ratingAvg} count={c.ratingCount} />
            <span className="text-[11px] text-muted-foreground tabular">通話 {c.callCount}件</span>
          </div>
        </div>
      )}
    </article>
  );
}

export function CreatorGrid({ items, compact, ribbon }: { items: CreatorCardData[]; compact?: boolean; ribbon?: string }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
      {items.map((c) => (
        <li key={c.id}>
          <CreatorCard c={c} compact={compact} ribbon={ribbon} />
        </li>
      ))}
    </ul>
  );
}
