import type { Metadata } from "next";
import Link from "next/link";
import { Info } from "lucide-react";
import { PageContainer, PageTitle } from "@/components/common/page";
import { Panel } from "@/components/creator/status";
import { WeeklyScheduleEditor } from "@/components/creator/weekly-schedule-editor";
import { DateOverrides } from "@/components/creator/date-overrides";
import { requirePageCreator } from "@/server/auth/session";
import { getCreatorSchedules, getOwnCreatorProfile } from "@/server/services/creators";
import { getSettings } from "@/server/services/settings";
import { WEEKDAY_LABELS, windowsForDate, type DateOverride, type WeeklyWindow } from "@/domain/slots";
import { addDays, jstDateString, jstDayOfWeek, jstToUtc, minutesToHHMM } from "@/domain/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "受付時間の設定" };

const hhmm = (m: number) => (m === 1440 ? "24:00" : minutesToHHMM(m));

export default async function CreatorSchedulePage() {
  const user = await requirePageCreator("/creator/schedule");
  const [rows, own, settings] = await Promise.all([getCreatorSchedules(user.creatorId), getOwnCreatorProfile(user.creatorId), getSettings()]);

  const weekly: WeeklyWindow[] = rows
    .filter((r) => r.kind === "weekly" && r.day_of_week !== null && r.is_available)
    .map((r) => ({ dayOfWeek: r.day_of_week!, startMinute: r.start_minute, endMinute: r.end_minute }));
  const overrides = rows
    .filter((r) => r.kind === "date" && r.date)
    .map((r) => ({ id: r.id, date: r.date!, startMinute: r.start_minute, endMinute: r.end_minute, isAvailable: r.is_available }));
  const domainOverrides: DateOverride[] = overrides.map(({ date, startMinute, endMinute, isAvailable }) => ({ date, startMinute, endMinute, isAvailable }));

  const today = jstDateString(new Date());
  const maxDate = addDays(today, settings.reservationMaxAdvanceDays);
  const preview = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, i);
    return { date, ranges: windowsForDate(date, weekly, domainOverrides) };
  });
  const leadHours = Math.round((settings.reservationMinLeadMinutes / 60) * 10) / 10;

  return (
    <PageContainer>
      <PageTitle title="受付時間の設定" description="予約を受け付ける時間帯を設定します。即時通話は、ダッシュボードで「受付中」にしている間いつでも受け付けられます。" />

      {!own.profile.accepts_reservations && (
        <p className="mb-5 flex items-start gap-2 rounded-2xl bg-warning-soft p-3 text-sm text-warning">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            現在「予約を受け付ける」がオフになっているため、購入者は予約できません。
            <Link href="/creator/profile#profile" className="ml-1 font-bold underline">
              プロフィール編集で変更
            </Link>
          </span>
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 content-start gap-5">
          <Panel labelledBy="weekly-title">
            <h2 id="weekly-title" className="text-base font-bold">
              毎週の受付時間
            </h2>
            <p className="mt-1 mb-4 text-xs text-muted-foreground">
              曜日ごとに予約を受け付ける時間帯を設定します（日本時間・30分単位）。予約は開始の{leadHours}時間前まで、{settings.reservationMaxAdvanceDays}日先まで受け付けます。
              {settings.reservationRequiresApproval && "予約申請はあなたが承認すると確定します。"}
            </p>
            <WeeklyScheduleEditor initial={weekly} />
          </Panel>
        </div>

        <div className="grid min-w-0 content-start gap-5">
          <Panel labelledBy="overrides-title">
            <h2 id="overrides-title" className="text-base font-bold">
              日付ごとの設定
            </h2>
            <p className="mt-1 mb-4 text-xs text-muted-foreground">お休みの日や、いつもと違う時間に受け付ける日を登録します。</p>
            <DateOverrides items={overrides} minDate={today} maxDate={maxDate} />
          </Panel>

          <Panel labelledBy="preview-title">
            <h2 id="preview-title" className="mb-3 text-base font-bold">
              今後2週間の受付予定
            </h2>
            <p className="mb-3 text-xs text-muted-foreground">保存済みの設定をもとに表示しています。既に予約が入っている時間は購入者には表示されません。</p>
            <ul className="grid gap-1 text-sm">
              {preview.map(({ date, ranges }) => {
                const dow = jstDayOfWeek(jstToUtc(date, 12 * 60));
                const [, m, d] = date.split("-").map(Number);
                return (
                  <li key={date} className="flex items-baseline gap-3 rounded-lg px-2 py-1 odd:bg-secondary/60">
                    <span className={cn("w-20 shrink-0 tabular", dow === 0 && "text-destructive", dow === 6 && "text-primary")}>
                      {m}/{d}（{WEEKDAY_LABELS[dow]}）
                    </span>
                    <span className={cn("tabular", ranges.length === 0 && "text-muted-foreground")}>
                      {ranges.length ? ranges.map(([s, e]) => `${hhmm(s)}〜${hhmm(e)}`).join(" / ") : "受付なし"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>
    </PageContainer>
  );
}
