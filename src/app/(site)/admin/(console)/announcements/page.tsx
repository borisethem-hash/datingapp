import type { Metadata } from "next";
import { Megaphone } from "lucide-react";
import { PageTitle, StatusPill } from "@/components/common/page";
import { EmptyState } from "@/components/common/empty-state";
import { AdminCard } from "@/components/admin/ui";
import { AUDIENCE_LABELS } from "@/components/admin/labels";
import { requirePageStaff } from "@/server/auth/session";
import { listAnnouncements } from "@/server/services/admin";
import { dateTimeJa } from "@/lib/format";
import { AnnouncementActions } from "./announcement-actions";
import { AnnouncementForm } from "./announcement-form";

export const metadata: Metadata = { title: "お知らせ管理" };

export default async function AdminAnnouncementsPage() {
  await requirePageStaff("/admin/announcements", { adminOnly: true });
  const rows = await listAnnouncements();
  return (
    <>
      <PageTitle title="お知らせ" description="公開すると、対象ユーザーの通知一覧にお知らせが届きます（最大5,000人）。" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <AdminCard title="新しいお知らせ" className="h-fit">
          <AnnouncementForm />
        </AdminCard>
        <section aria-labelledby="ann-history" className="min-w-0">
          <h2 id="ann-history" className="mb-3 font-heading text-base font-bold">
            これまでのお知らせ
          </h2>
          {rows.length === 0 ? (
            <EmptyState icon={Megaphone} title="お知らせはまだありません" />
          ) : (
            <div className="grid gap-3">
              {rows.map((a) => (
                <AdminCard key={a.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    {a.published_at ? <StatusPill tone="success">公開済み</StatusPill> : <StatusPill>下書き</StatusPill>}
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{AUDIENCE_LABELS[a.audience] ?? a.audience}</span>
                    <span className="text-xs text-muted-foreground">{dateTimeJa(a.published_at ?? a.created_at)}</span>
                  </div>
                  <h3 className="mt-2 font-bold break-words">{a.title}</h3>
                  <p className="mt-1 line-clamp-4 text-sm break-words whitespace-pre-wrap text-muted-foreground">{a.body}</p>
                  <AnnouncementActions item={{ id: a.id, title: a.title, body: a.body, audience: a.audience as "all" | "customers" | "creators", published: a.published_at !== null }} />
                </AdminCard>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
