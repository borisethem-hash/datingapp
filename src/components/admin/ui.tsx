import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { StatusPill } from "@/components/common/page";
import { cn } from "@/lib/utils";
import type { LabelTone } from "./labels";

/** Standard admin card surface. */
export function AdminCard({
  title,
  description,
  action,
  children,
  className,
  flush = false,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Remove inner padding (for tables that should touch the card edges). */
  flush?: boolean;
}) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-border/80 bg-white shadow-card", flush ? "overflow-hidden" : "p-5", className)}>
      {(title || action) && (
        <div className={cn("flex flex-wrap items-start justify-between gap-3", flush ? "px-5 pt-5 pb-3" : "mb-4")}>
          <div className="min-w-0">
            {title && <h2 className="font-heading text-base font-bold">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Pill({ value }: { value: LabelTone }) {
  return <StatusPill tone={value.tone}>{value.label}</StatusPill>;
}

/** Link-based filter chips (works without JavaScript and keeps state in the URL). */
export function FilterLinks({ items, label = "絞り込み" }: { items: { label: string; href: string; active: boolean; count?: number }[]; label?: string }) {
  return (
    <nav aria-label={label} className="scrollbar-none -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "page" : undefined}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-sm whitespace-nowrap transition-colors",
            i.active ? "border-transparent bg-primary font-bold text-primary-foreground" : "border-border bg-white hover:bg-secondary",
          )}
        >
          {i.label}
          {typeof i.count === "number" && (
            <span className={cn("rounded-full px-1.5 text-xs tabular", i.active ? "bg-white/20" : "bg-secondary text-muted-foreground")}>{i.count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

export function buildHref(base: string, params: Record<string, string | number | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== "") sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function Pagination({
  base,
  params,
  page,
  total,
  perPage,
}: {
  base: string;
  params: Record<string, string | number | null | undefined>;
  page: number;
  total: number;
  perPage: number;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (pages <= 1 && page <= 1) return null;
  const prev = page > 1 ? buildHref(base, { ...params, page: page - 1 }) : null;
  const next = page < pages ? buildHref(base, { ...params, page: page + 1 }) : null;
  const btn = "inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-white px-3 text-sm hover:bg-secondary";
  return (
    <nav aria-label="ページ送り" className="mt-4 flex items-center justify-between gap-3 text-sm">
      {prev ? (
        <Link href={prev} className={btn}>
          <ChevronLeft className="size-4" aria-hidden />
          前へ
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground tabular">
        {page} / {pages} ページ（全{total.toLocaleString("ja-JP")}件）
      </span>
      {next ? (
        <Link href={next} className={btn}>
          次へ
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** Simple definition list for detail screens. */
export function KeyValues({ items, className }: { items: { label: string; value: React.ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2", className)}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className="mt-0.5 break-words">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Collapsible JSON preview for audit / job results. */
export function JsonPreview({ value, summary = "詳細" }: { value: unknown; summary?: string }) {
  const empty = value === null || value === undefined || (typeof value === "object" && Object.keys(value as object).length === 0);
  if (empty) return <span className="text-muted-foreground">-</span>;
  return (
    <details className="max-w-md">
      <summary className="cursor-pointer text-xs text-primary">{summary}</summary>
      <pre className="mt-1 max-h-64 overflow-auto rounded-lg bg-secondary p-2 text-[11px] leading-relaxed whitespace-pre-wrap break-all">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

/** Empty-row placeholder for tables. */
export function EmptyRow({ colSpan, children = "該当するデータはありません" }: { colSpan: number; children?: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-2 py-10 text-center text-sm text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

export function DemoTag({ show }: { show: boolean }) {
  if (!show) return null;
  return <span className="ml-1 rounded bg-secondary px-1 text-[10px] font-bold text-muted-foreground">DEMO</span>;
}

/** Parses ?page= safely. */
export function pageParam(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 && n < 100000 ? n : 1;
}

export function strParam(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.length <= 200 ? s : undefined;
}

/** Returns v only when it is one of the allowed values. */
export function enumParam<T extends string>(v: string | string[] | undefined, allowed: readonly T[]): T | undefined {
  const s = strParam(v);
  return s && (allowed as readonly string[]).includes(s) ? (s as T) : undefined;
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
