import Link from "next/link";
import { ChevronLeft, ChevronRight, SlidersHorizontal, UserSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/common/native-select";
import { EmptyState } from "@/components/common/empty-state";
import { CreatorGrid } from "./creator-card";
import { PresenceRealtime } from "./live-presence";
import { SortSelect } from "./sort-select";
import { searchCreators, type CreatorSort } from "@/server/services/creators";

export type SearchParams = Record<string, string | string[] | undefined>;

const PRICE_STEPS = [100, 200, 300, 500, 1000];
const SORTS: CreatorSort[] = ["recommended", "rating", "popular", "new", "price_asc"];

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function parseSearch(sp: SearchParams, forcedCategory?: string) {
  const sortRaw = one(sp.sort) as CreatorSort | undefined;
  const num = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
  return {
    q: one(sp.q)?.slice(0, 50) ?? "",
    category: forcedCategory ?? one(sp.category) ?? "",
    minPrice: num(one(sp.min)),
    maxPrice: num(one(sp.max)),
    onlineOnly: one(sp.online) === "1",
    reservable: one(sp.reservable) === "1",
    sort: sortRaw && SORTS.includes(sortRaw) ? sortRaw : ("recommended" as CreatorSort),
    page: Math.max(1, num(one(sp.page)) ?? 1),
  };
}

export async function SearchView({
  sp,
  basePath,
  categories,
  viewerId,
  forcedCategory,
}: {
  sp: SearchParams;
  basePath: string;
  categories: { slug: string; name: string }[];
  viewerId: string | null;
  forcedCategory?: string;
}) {
  const f = parseSearch(sp, forcedCategory);
  const result = await searchCreators({
    q: f.q || undefined,
    category: f.category || undefined,
    minPrice: f.minPrice,
    maxPrice: f.maxPrice,
    onlineOnly: f.onlineOnly,
    reservable: f.reservable,
    sort: f.sort,
    page: f.page,
    perPage: 20,
    viewerId,
  });
  const pages = Math.max(1, Math.ceil(result.total / result.perPage));
  const pageHref = (p: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = one(v);
      if (value && k !== "page") params.set(k, value);
    }
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const activeFilters = [f.q, !forcedCategory && f.category, f.minPrice, f.maxPrice, f.onlineOnly, f.reservable].filter(Boolean).length;

  const filterForm = (idPrefix: string) => (
        <form action={basePath} method="get" className="space-y-4 border-t p-3" role="search">
          {f.sort !== "recommended" && <input type="hidden" name="sort" value={f.sort} />}
          <div className="space-y-1.5">
            <label htmlFor={idPrefix + "-q"} className="text-xs font-bold">
              キーワード
            </label>
            <Input id={idPrefix + "-q"} name="q" defaultValue={f.q} placeholder="例：恋愛相談、ゲーム" />
          </div>
          {!forcedCategory && (
            <div className="space-y-1.5">
              <label htmlFor={idPrefix + "-cat"} className="text-xs font-bold">
                カテゴリー
              </label>
              <NativeSelect id={idPrefix + "-cat"} name="category" defaultValue={f.category}>
                <option value="">すべて</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-bold">1分あたりの料金</legend>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
              <NativeSelect name="min" defaultValue={f.minPrice?.toString() ?? ""} aria-label="下限">
                <option value="">下限なし</option>
                {PRICE_STEPS.map((p) => (
                  <option key={p} value={p}>
                    {p}円
                  </option>
                ))}
              </NativeSelect>
              <span className="text-xs text-muted-foreground">〜</span>
              <NativeSelect name="max" defaultValue={f.maxPrice?.toString() ?? ""} aria-label="上限">
                <option value="">上限なし</option>
                {PRICE_STEPS.map((p) => (
                  <option key={p} value={p}>
                    {p}円
                  </option>
                ))}
              </NativeSelect>
            </div>
          </fieldset>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="online" value="1" defaultChecked={f.onlineOnly} className="size-4 accent-[var(--primary)]" />
              オンラインのみ
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="reservable" value="1" defaultChecked={f.reservable} className="size-4 accent-[var(--primary)]" />
              予約可能
            </label>
          </div>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1">
              この条件で探す
            </Button>
            <Button asChild variant="ghost">
              <Link href={basePath}>クリア</Link>
            </Button>
          </div>
        </form>
  );

  const filterTitle = (
    <>
      <SlidersHorizontal className="size-4" aria-hidden />
      絞り込み{activeFilters > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-white">{activeFilters}</span>}
    </>
  );

  return (
    <div className="grid gap-6 md:grid-cols-[240px_1fr]">
      <details className="group rounded-2xl border bg-white shadow-card md:hidden" open={activeFilters > 0 ? true : undefined}>
        <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-bold">
          {filterTitle}
          <ChevronRight className="ml-auto size-4 transition-transform group-open:rotate-90" aria-hidden />
        </summary>
        {filterForm("m")}
      </details>
      <aside className="hidden self-start overflow-hidden rounded-2xl border bg-white shadow-card md:block" aria-label="絞り込み">
        <p className="flex items-center gap-2 bg-secondary/60 p-3 text-sm font-bold">{filterTitle}</p>
        {filterForm("d")}
      </aside>

      <div className="min-w-0">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            <strong className="text-lg text-primary tabular">{result.total}</strong>人の出品者
          </p>
          <SortSelect value={f.sort} />
        </div>
        {result.items.length === 0 ? (
          activeFilters > 0 ? (
            <EmptyState icon={UserSearch} title="条件に合う出品者はいません" action={<Button asChild variant="outline"><Link href={basePath}>条件をクリア</Link></Button>} />
          ) : (
            <EmptyState icon={UserSearch} title={forcedCategory ? "このカテゴリーの出品者はまだいません" : "出品者はまだいません"} />
          )
        ) : (
          <>
            <PresenceRealtime />
            <CreatorGrid items={result.items} />
          </>
        )}
        {pages > 1 && (
          <nav className="mt-6 flex items-center justify-center gap-2" aria-label="ページ送り">
            <Button asChild variant="outline" size="sm" aria-disabled={f.page <= 1} className={f.page <= 1 ? "pointer-events-none opacity-50" : undefined}>
              <Link href={pageHref(f.page - 1)}>
                <ChevronLeft aria-hidden />
                前へ
              </Link>
            </Button>
            <span className="text-sm tabular">
              {f.page} / {pages}
            </span>
            <Button asChild variant="outline" size="sm" aria-disabled={f.page >= pages} className={f.page >= pages ? "pointer-events-none opacity-50" : undefined}>
              <Link href={pageHref(f.page + 1)}>
                次へ
                <ChevronRight aria-hidden />
              </Link>
            </Button>
          </nav>
        )}
      </div>
    </div>
  );
}
