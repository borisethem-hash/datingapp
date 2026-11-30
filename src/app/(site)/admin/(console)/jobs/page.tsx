import type { Metadata } from "next";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, JsonPreview, KeyValues, Pill } from "@/components/admin/ui";
import { JOB_LABELS, jobStatus } from "@/components/admin/labels";
import { RunPayoutsButton } from "@/components/admin/run-payouts-button";
import { requirePageStaff } from "@/server/auth/session";
import { listJobRuns } from "@/server/services/jobs";
import { getServiceStatus } from "@/server/env";
import { dateTimeJa, durationJa, relativeJa } from "@/lib/format";

export const metadata: Metadata = { title: "定期ジョブ" };

export default async function AdminJobsPage() {
  await requirePageStaff("/admin/jobs", { adminOnly: true });
  const rows = await listJobRuns(50);
  const cron = getServiceStatus().cron;
  const lastOf = (name: string) => rows.find((r) => r.job_name === name);

  return (
    <>
      <PageTitle title="定期ジョブ" description="決済の整合・予約の期限処理・報酬の確定と出金を定期的に実行します。" actions={<RunPayoutsButton />} />
      <AdminCard className="mb-6" title="実行状況">
        <KeyValues
          className="lg:grid-cols-3"
          items={[
            {
              label: "CRON_SECRET",
              value: cron === "ok" ? "設定済み" : cron === "demo" ? "デモモード（未設定）" : <span className="text-destructive">未設定（定期実行できません）</span>,
            },
            ...(["reconcile", "payouts"] as const).map((name) => {
              const last = lastOf(name);
              return {
                label: `${JOB_LABELS[name]}の最終実行`,
                value: last ? (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <Pill value={jobStatus(last.status)} />
                    <span>{relativeJa(last.started_at)}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">実行記録なし</span>
                ),
              };
            }),
          ]}
        />
      </AdminCard>
      <AdminCard title="実行履歴" description="直近50件" flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">開始日時</TableHead>
              <TableHead>ジョブ</TableHead>
              <TableHead>状態</TableHead>
              <TableHead className="text-right">所要時間</TableHead>
              <TableHead>結果</TableHead>
              <TableHead className="pr-5">エラー</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <EmptyRow colSpan={6}>実行記録はありません</EmptyRow>}
            {rows.map((r) => {
              const ms = r.finished_at ? new Date(r.finished_at).getTime() - new Date(r.started_at).getTime() : null;
              return (
                <TableRow key={r.id} className="align-top">
                  <TableCell className="pl-5 align-top text-muted-foreground">{dateTimeJa(r.started_at)}</TableCell>
                  <TableCell className="align-top">{JOB_LABELS[r.job_name] ?? r.job_name}</TableCell>
                  <TableCell className="align-top">
                    <Pill value={jobStatus(r.status)} />
                  </TableCell>
                  <TableCell className="text-right align-top tabular">{ms === null ? "-" : ms < 1000 ? `${ms}ms` : durationJa(ms / 1000)}</TableCell>
                  <TableCell className="align-top whitespace-normal">
                    <JsonPreview value={r.result} summary="結果を表示" />
                  </TableCell>
                  <TableCell className="max-w-72 pr-5 align-top text-xs whitespace-normal break-words text-destructive">{r.error ?? ""}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </AdminCard>
    </>
  );
}
