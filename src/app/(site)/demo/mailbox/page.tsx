import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Inbox, Mail, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, PageTitle } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { getEnv } from "@/server/env";
import { getDb } from "@/server/db";
import { getCurrentUser } from "@/server/auth/session";
import { dateTimeJa, relativeJa } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "デモ用メールボックス", robots: { index: false, follow: false } };

interface OutboxRow {
  id: string;
  to_email: string;
  subject: string;
  body: string;
  created_at: Date;
}

const URL_RE = /(https?:\/\/[^\s<>"'「」（）()]+)/g;

/** Plain-text body with http(s) URLs turned into links. Same-origin links open in place. */
function Linkified({ text, appUrl }: { text: string; appUrl: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return <span key={i}>{part}</span>;
        const internal = part.startsWith(appUrl);
        return (
          <a
            key={i}
            href={part}
            className="break-all font-medium text-primary underline underline-offset-2"
            {...(internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}
          >
            {part}
          </a>
        );
      })}
    </>
  );
}

export default async function DemoMailboxPage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const env = getEnv();
  if (!env.demoMode) notFound();
  const [sp, user] = await Promise.all([searchParams, getCurrentUser()]);
  const to = sp.to && sp.to.length <= 254 ? sp.to : null;
  const db = await getDb();
  const rows = await db.query<OutboxRow>(
    `select id, to_email, subject, body, created_at from public.demo_outbox
     where ($1::text is null or lower(to_email) = lower($1::text))
     order by created_at desc limit 100`,
    [to],
  );
  const now = requestTime();
  const mine = user?.email ?? null;

  const filters = [
    { href: "/demo/mailbox", label: "すべて", active: !to },
    ...(mine ? [{ href: `/demo/mailbox?to=${encodeURIComponent(mine)}`, label: "自分宛て", active: to?.toLowerCase() === mine.toLowerCase() }] : []),
  ];

  return (
    <PageContainer narrow>
      <PageTitle
        title="デモ用メールボックス"
        back="/demo"
        description="デモモードで送信されたメールは、実際には送られずここに保存されます（新しい順・最大100件）。"
        actions={
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link href={to ? `/demo/mailbox?to=${encodeURIComponent(to)}` : "/demo/mailbox"}>
              <RefreshCw aria-hidden />
              更新
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        {filters.map((f) => (
          <Link
            key={f.href}
            href={f.href}
            aria-current={f.active ? "page" : undefined}
            className={cn("rounded-full border px-3.5 py-1 font-medium", f.active ? "border-brand/40 bg-brand-soft text-primary" : "border-border/80 bg-white text-muted-foreground hover:text-foreground")}
          >
            {f.label}
          </Link>
        ))}
        {to && !filters.some((f) => f.active && f.label !== "すべて") && <span className="text-xs text-muted-foreground">宛先：{to}</span>}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Inbox} title="メールはまだありません" description="パスワードの再設定や、予約・決済の通知メールがここに届きます。" />
      ) : (
        <ul className="grid gap-3">
          {rows.map((m, i) => (
            <li key={m.id}>
              <details open={i === 0} className="group rounded-2xl border border-border/80 bg-white shadow-card">
                <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-primary">
                    <Mail className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{m.subject}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">宛先：{m.to_email}</span>
                  </span>
                  <time className="shrink-0 text-[11px] text-muted-foreground" title={dateTimeJa(m.created_at)}>
                    {relativeJa(m.created_at, now)}
                  </time>
                </summary>
                <div className="border-t border-border/60 px-4 pt-3 pb-4">
                  <p className="text-sm leading-7 break-words whitespace-pre-wrap">
                    <Linkified text={m.body} appUrl={env.appUrl} />
                  </p>
                  <div className="mt-3 flex justify-end">
                    <Link href={`/demo/mailbox?to=${encodeURIComponent(m.to_email)}`} className="text-xs text-primary hover:underline">
                      この宛先のメールだけ表示
                    </Link>
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}

/** Wall-clock time of this (dynamic, per-request) render. */
function requestTime(): number {
  return Date.now();
}
