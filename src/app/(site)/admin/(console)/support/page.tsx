import type { Metadata } from "next";
import { LifeBuoy, Mail } from "lucide-react";
import { PageTitle } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { AdminCard, FilterLinks, Pill, buildHref, enumParam, type SearchParams } from "@/components/admin/ui";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_KEYS, supportStatus } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listSupportTickets } from "@/server/services/admin";
import { dateTimeJa } from "@/lib/format";
import { TicketDialog } from "./support-actions";

export const metadata: Metadata = { title: "お問い合わせ" };

const FILTERS = ["active", ...SUPPORT_STATUS_KEYS, "all"] as const;

export default async function AdminSupportPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePageStaff("/admin/support");
  const sp = await searchParams;
  const filter = enumParam(sp.status, FILTERS) ?? "active";
  const all = await listSupportTickets();
  const rows = all.filter((t) => (filter === "all" ? true : filter === "active" ? t.status !== "closed" : t.status === filter));
  const count = (f: (typeof FILTERS)[number]) => all.filter((t) => (f === "all" ? true : f === "active" ? t.status !== "closed" : t.status === f)).length;

  return (
    <>
      <PageTitle title="お問い合わせ" description="お問い合わせフォームから届いた内容です。返信はメールで行ってください。" />
      <FilterLinks
        label="状態で絞り込み"
        items={FILTERS.map((f) => ({
          label: f === "active" ? "未完了" : f === "all" ? "すべて" : supportStatus(f).label,
          href: buildHref("/admin/support", { status: f === "active" ? null : f }),
          active: filter === f,
          count: count(f),
        }))}
      />
      {rows.length === 0 ? (
        <EmptyState icon={LifeBuoy} title="該当するお問い合わせはありません" />
      ) : (
        <div className="grid gap-3">
          {rows.map((t) => (
            <AdminCard key={t.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill value={supportStatus(t.status)} />
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{SUPPORT_CATEGORY_LABELS[t.category] ?? t.category}</span>
                    <span className="text-xs text-muted-foreground">{dateTimeJa(t.created_at)}</span>
                  </div>
                  <h2 className="mt-1 font-bold break-words">{t.subject}</h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                    <Mail className="size-3.5" aria-hidden />
                    <a href={`mailto:${t.email}`} className="text-primary hover:underline">
                      {t.email}
                    </a>
                    {t.name && <span>（{t.name}）</span>}
                  </p>
                </div>
                <TicketDialog ticketId={t.id} subject={t.subject} status={t.status} note={t.admin_note} />
              </div>
              <p className="mt-3 rounded-xl bg-secondary p-3 text-sm break-words whitespace-pre-wrap">{t.body}</p>
              {t.admin_note && (
                <p className="mt-2 text-sm">
                  <span className="text-xs font-bold text-muted-foreground">対応メモ: </span>
                  {t.admin_note}
                </p>
              )}
            </AdminCard>
          ))}
        </div>
      )}
    </>
  );
}
