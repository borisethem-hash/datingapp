import type { Metadata } from "next";
import { PageTitle } from "@/components/common/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminCard, EmptyRow, JsonPreview, KeyValues, Pill } from "@/components/admin/ui";
import { JOB_LABELS, jobStatus } from "@/components/admin/labels";
import { RunPayoutsButton } from "@/components/admin/run-payouts-button";
import { RunReconcileButton } from "@/components/admin/run-reconcile-button";
import { requirePageStaff } from "@/server/auth/session";
import { lastJobRuns, listJobRuns } from "@/server/services/jobs";
import { listProblemWebhooks } from "@/server/services/admin";
import { schedulerEnabled } from "@/server/scheduler";
import { getServiceStatus } from "@/server/env";
import { dateTimeJa, durationJa, relativeJa } from "@/lib/format";

export const metadata: Metadata = { title: "定期ジョブ" };

export default async function AdminJobsPage() {
  await requirePageStaff("/admin/jobs", { adminOnly: true });
  const [rows, lastRuns, webhooks] = await Promise.all([listJobRuns(50), lastJobRuns(), listProblemWebhooks()]);
  const scheduler = schedulerEnabled();
  const cron = getServiceStatus().cron;
  const lastOf = (name: string) => lastRuns.find((r) => r.job_name === name);

  return (
    <>
      <PageTitle title="定期ジョブ" description="決済の整合・予約の期限処理・報酬の確定と出金を定期的に実行します。" actions={<><RunReconcileButton /><RunPayoutsButton /></>} />
      <AdminCard className="mb-6" title="実行状況">
        <KeyValues
          className="lg:grid-cols-3"
          items={[
            {
              label: "自動実行",
              value: scheduler ? (
                "サーバー内で実行（整合処理は毎分・出金は12時間ごと）"
              ) : cron === "ok" ? (
                "外部の定期実行サービスから実行"
              ) : (
                <span className="text-destructive">停止中（CRON_SECRET を設定し、外部から定期実行してください）</span>
              ),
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
      {webhooks.length > 0 && (
        <AdminCard className="mb-6" title="処理できていない Webhook" description="自動で再試行されます（最大6回）。" flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">受信日時</TableHead>
                <TableHead>送信元</TableHead>
                <TableHead>種類</TableHead>
                <TableHead className="text-right">試行</TableHead>
                <TableHead className="pr-5">エラー</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {webhooks.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="pl-5 text-muted-foreground">{dateTimeJa(w.received_at)}</TableCell>
                  <TableCell>{w.provider}</TableCell>
                  <TableCell className="font-mono text-xs">{w.event_type}</TableCell>
                  <TableCell className="text-right tabular">{w.attempts}</TableCell>
                  <TableCell className="max-w-96 pr-5 text-xs break-words whitespace-normal text-destructive">{w.last_error ?? ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </AdminCard>
      )}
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
