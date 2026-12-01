import Link from "next/link";
import { BadgeCheck, Phone } from "lucide-react";
import type { CreatorCard as CreatorCardData } from "@/server/services/creators";
import { LivePresenceBadge } from "./live-presence";
import { RatingInline } from "./rating";
import { FavoriteButton } from "./favorite-button";
import { perMinute } from "@/lib/format";
import { cn } from "@/lib/utils";

export function CreatorCard({ c, compact = false }: { c: CreatorCardData; compact?: boolean }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative aspect-[4/5] overflow-hidden bg-secondary">
        {c.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user images (Supabase Storage / demo SVG), sizes vary
          <img src={c.imageUrl} alt="" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" loading="lazy" decoding="async" />
        ) : (
          <div className="grid size-full place-items-center text-4xl font-bold text-muted-foreground">{c.displayName.slice(0, 1)}</div>
        )}
        <LivePresenceBadge creatorId={c.id} initial={c.presence} solid className="absolute top-2 left-2" />
        <FavoriteButton creatorId={c.id} initial={c.isFavorite} className="absolute top-2 right-2 z-10" />
        {c.isDemo && <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">DEMO</span>}
      </div>
      <div className={cn("flex flex-1 flex-col gap-1 p-3", compact && "p-2.5")}>
        <h3 className="flex items-center gap-1 text-sm font-bold">
          <Link href={`/creators/${c.slug}`} className="truncate after:absolute after:inset-0">
            {c.displayName}
          </Link>
          {c.verified && <BadgeCheck className="size-4 shrink-0 text-primary" aria-label="本人確認済み" />}
        </h3>
        {!compact && c.catchphrase && <p className="line-clamp-2 text-xs text-muted-foreground">{c.catchphrase}</p>}
        {!compact && c.categories.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="カテゴリー">
            {c.categories.slice(0, 2).map((cat) => (
              <li key={cat.slug} className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-primary">
                {cat.name}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <div className="min-w-0">
            <RatingInline avg={c.ratingAvg} count={c.ratingCount} />
            {!compact && <p className="text-[11px] text-muted-foreground">通話実績 {c.callCount}件</p>}
          </div>
          <p className="flex shrink-0 items-center gap-0.5 text-sm font-bold text-primary tabular">
            <Phone className="size-3.5" aria-hidden />
            {perMinute(c.pricePerMinute)}
          </p>
        </div>
      </div>
    </article>
  );
}

export function CreatorGrid({ items, compact }: { items: CreatorCardData[]; compact?: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((c) => (
        <li key={c.id}>
          <CreatorCard c={c} compact={compact} />
        </li>
      ))}
    </ul>
  );
}
