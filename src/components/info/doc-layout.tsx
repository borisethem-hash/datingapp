import Link from "next/link";
import { ChevronRight, FileText, ListOrdered, Mail } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared "readable document" layout for terms, policies and other static pages:
 * hero with version, table of contents (sticky on desktop, collapsible on phones),
 * comfortable Japanese typography and links to the related documents.
 */

export interface DocSection {
  id: string;
  title: string;
  content: React.ReactNode;
}

export const INFO_DOCS = [
  { href: "/terms", label: "利用規約" },
  { href: "/privacy", label: "プライバシーポリシー" },
  { href: "/legal", label: "特定商取引法に基づく表記" },
  { href: "/refund-policy", label: "キャンセル・返金ポリシー" },
  { href: "/prohibited", label: "禁止事項" },
  { href: "/creator-terms", label: "出品者利用規約" },
  { href: "/guidelines", label: "出品者ガイドライン" },
  { href: "/verification-policy", label: "本人確認方針" },
  { href: "/safety", label: "安心・安全への取り組み" },
] as const;

/** Typography for document bodies (no typography plugin in this project). */
export const proseClass =
  "text-[15px] leading-8 text-foreground/90 [&_p]:mt-3 [&_p:first-child]:mt-0 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_li]:pl-0.5 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-bold [&_strong]:text-foreground [&_h3]:mt-6 [&_h3]:text-base";

/** "2026-11-draft" → "2026年11月版（草案）", "2026-11-30" → "2026年11月30日". */
export function formatVersion(v: string): string {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?(.*)$/.exec(v.trim());
  if (!m) return v;
  const [, y, mo, d, rest = ""] = m;
  const base = d ? `${y}年${Number(mo)}月${Number(d)}日` : `${y}年${Number(mo)}月版`;
  if (/draft/i.test(rest)) return `${base}（草案）`;
  const suffix = rest.replace(/^[-_\s]+/, "");
  return suffix ? `${base} ${suffix}` : base;
}

export function isDraftVersion(v: string): boolean {
  return /draft/i.test(v);
}

/** Numbered clauses (項): 1. 2. 3. */
export function Clauses({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ol className={cn("mt-3 list-decimal space-y-2 pl-6 marker:font-bold marker:text-primary/80 first:mt-0", className)}>{children}</ol>;
}

/** Japanese-style items (号): （1）（2）… */
export function Items({ items, className }: { items: React.ReactNode[]; className?: string }) {
  return (
    <ol className={cn("mt-2 space-y-1.5", className)}>
      {items.map((item, i) => (
        <li key={i} className="flex gap-1.5">
          <span className="shrink-0 text-muted-foreground tabular">（{i + 1}）</span>
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ol>
  );
}

/** Highlighted note inside a document. */
export function DocNote({ children, tone = "info", className }: { children: React.ReactNode; tone?: "info" | "warning"; className?: string }) {
  return (
    <div
      className={cn(
        "mt-4 rounded-xl border p-4 text-sm leading-7 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
        tone === "warning" ? "border-highlight/40 bg-highlight-soft" : "border-brand/20 bg-brand-soft/70",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Toc({ sections }: { sections: DocSection[] }) {
  return (
    <ol className="space-y-0.5 text-sm">
      {sections.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className="block rounded-lg px-2 py-1.5 leading-snug text-muted-foreground transition-colors hover:bg-brand-soft hover:text-primary">
            {s.title}
          </a>
        </li>
      ))}
    </ol>
  );
}

export function DocPage({
  title,
  lead,
  version,
  sections,
  preface,
  currentHref,
  kicker = "規約・ポリシー",
  children,
}: {
  title: string;
  lead?: React.ReactNode;
  /** settings.termsVersion / privacyVersion. Versions containing "draft" show a review notice. */
  version?: string;
  sections: DocSection[];
  preface?: React.ReactNode;
  currentHref: string;
  kicker?: string;
  children?: React.ReactNode;
}) {
  const showToc = sections.length >= 3;
  const draft = version ? isDraftVersion(version) : false;
  return (
    <>
      <div className="bg-blush border-b border-border/60">
        <div className="mx-auto max-w-5xl px-4 py-8 md:py-12">
          <nav aria-label="パンくずリスト" className="text-xs text-muted-foreground">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <Link href="/" className="hover:text-foreground hover:underline">
                  ホーム
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="size-3" />
              </li>
              <li>{kicker}</li>
              <li aria-hidden>
                <ChevronRight className="size-3" />
              </li>
              <li aria-current="page" className="text-foreground">
                {title}
              </li>
            </ol>
          </nav>
          <h1 className="mt-3 text-2xl md:text-3xl">{title}</h1>
          {lead && <div className="mt-3 max-w-2xl text-sm leading-7 text-muted-foreground md:text-base md:leading-8">{lead}</div>}
          {version && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-white/80 px-3 py-1 font-medium shadow-card">
                <FileText className="size-3.5 text-primary" aria-hidden />
                最終更新：{formatVersion(version)}
              </span>
              {draft && <span className="text-muted-foreground">※ この文書は運営者および専門家による確認前の草案です。内容は確定時に変更される場合があります。</span>}
            </div>
          )}
        </div>
      </div>

      <div className={cn("mx-auto max-w-5xl px-4 py-8 md:py-10", showToc && "lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12")}>
        {showToc && (
          <aside className="mb-6 lg:mb-0">
            <details className="group rounded-2xl border border-border/80 bg-white shadow-card lg:hidden">
              <summary className="flex cursor-pointer list-none items-center gap-2 p-4 text-sm font-bold [&::-webkit-details-marker]:hidden">
                <ListOrdered className="size-4 text-primary" aria-hidden />
                目次
                <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
              </summary>
              <nav aria-label="目次" className="border-t border-border/60 p-2">
                <Toc sections={sections} />
              </nav>
            </details>
            <nav aria-label="目次" className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto pr-1 lg:block">
              <p className="mb-2 flex items-center gap-1.5 px-2 text-xs font-bold tracking-wider text-muted-foreground">
                <ListOrdered className="size-3.5" aria-hidden />
                目次
              </p>
              <Toc sections={sections} />
            </nav>
          </aside>
        )}

        <article className="min-w-0 max-w-3xl">
          {preface && <div className={cn(proseClass, "mb-8")}>{preface}</div>}
          {sections.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="mt-7 scroll-mt-20 border-t border-border/60 pt-7 pb-1 first:mt-0 first:border-t-0 first:pt-0">
              <h2 id={`${s.id}-title`} className="text-lg md:text-xl">
                {s.title}
              </h2>
              <div className={cn(proseClass, "mt-3")}>{s.content}</div>
            </section>
          ))}
          {children}
          <RelatedDocs current={currentHref} />
        </article>
      </div>
    </>
  );
}

export function RelatedDocs({ current }: { current: string }) {
  return (
    <aside aria-labelledby="related-docs-title" className="mt-12 rounded-2xl border border-border/80 bg-secondary/60 p-5">
      <h2 id="related-docs-title" className="text-base">
        関連する規約・ポリシー
      </h2>
      <ul className="mt-3 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
        {INFO_DOCS.filter((d) => d.href !== current).map((d) => (
          <li key={d.href}>
            <Link href={d.href} className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary hover:underline">
              <ChevronRight className="size-3.5" aria-hidden />
              {d.label}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-center gap-1.5 text-sm">
        <Mail className="size-4 text-primary" aria-hidden />
        ご不明な点は
        <Link href="/contact" className="font-bold text-primary hover:underline">
          お問い合わせフォーム
        </Link>
        からご連絡ください。
      </p>
    </aside>
  );
}

/**
 * Renders an operator-supplied plain-text document (e.g. settings.termsOverride).
 * Lines like "第1条（目的）" or "# 見出し" become sections; blank lines separate paragraphs.
 */
export function parsePlainDoc(text: string): { preface: React.ReactNode; sections: DocSection[] } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: { title: string; body: string[] }[] = [];
  const preface: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const md = /^#{1,3}\s+(.+)$/.exec(trimmed);
    const article = trimmed.length <= 40 && /^第[0-9０-９一二三四五六七八九十百千]+条/.test(trimmed);
    if (md || article) {
      blocks.push({ title: (md ? md[1]! : trimmed).trim(), body: [] });
      continue;
    }
    (blocks.at(-1)?.body ?? preface).push(line);
  }
  const paragraphs = (body: string[]) =>
    body
      .join("\n")
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p, i) => (
        <p key={i} className="whitespace-pre-wrap">
          {p}
        </p>
      ));
  return {
    preface: preface.some((l) => l.trim()) ? <>{paragraphs(preface)}</> : null,
    sections: blocks.map((b, i) => ({ id: `section-${i + 1}`, title: b.title, content: <>{paragraphs(b.body)}</> })),
  };
}
