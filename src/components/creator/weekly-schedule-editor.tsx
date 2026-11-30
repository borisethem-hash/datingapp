"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/common/native-select";
import { saveWeeklyScheduleAction } from "@/app/(site)/creator/actions";
import { WEEKDAY_LABELS } from "@/domain/slots";
import { minutesToHHMM } from "@/domain/time";
import { cn } from "@/lib/utils";

interface Row {
  key: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const STEP = 30;
const START_OPTIONS = Array.from({ length: 1440 / STEP }, (_, i) => i * STEP);
const END_OPTIONS = Array.from({ length: 1440 / STEP }, (_, i) => (i + 1) * STEP);

let seq = 0;
const nextKey = () => `w${++seq}`;

/** Keeps a legacy value (not on the 30-minute grid) selectable. */
function withValue(options: number[], v: number): number[] {
  return options.includes(v) ? options : [...options, v].sort((a, b) => a - b);
}

function hhmm(m: number): string {
  return m === 1440 ? "24:00" : minutesToHHMM(m);
}

function overlaps(rows: Row[]): Set<string> {
  const bad = new Set<string>();
  for (const d of DAY_ORDER) {
    const day = rows.filter((r) => r.dayOfWeek === d).sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < day.length; i++) {
      if (day[i]!.startMinute < day[i - 1]!.endMinute) {
        bad.add(day[i]!.key);
        bad.add(day[i - 1]!.key);
      }
    }
  }
  return bad;
}

export function WeeklyScheduleEditor({ initial }: { initial: { dayOfWeek: number; startMinute: number; endMinute: number }[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => initial.map((w) => ({ ...w, key: nextKey() })));
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();

  const invalid = new Set(rows.filter((r) => r.endMinute <= r.startMinute).map((r) => r.key));
  const overlapping = overlaps(rows);
  const hasError = invalid.size > 0 || overlapping.size > 0;

  function update(next: Row[]) {
    setRows(next);
    setDirty(true);
  }

  function add(day: number) {
    const day_rows = rows.filter((r) => r.dayOfWeek === day).sort((a, b) => a.endMinute - b.endMinute);
    const last = day_rows[day_rows.length - 1];
    const startMinute = last ? Math.min(last.endMinute + 60, 1380) : 20 * 60;
    const endMinute = Math.min(startMinute + 120, 1440);
    update([...rows, { key: nextKey(), dayOfWeek: day, startMinute, endMinute }]);
  }

  function copyToWeekdays(day: number) {
    const src = rows.filter((r) => r.dayOfWeek === day);
    const targets = [1, 2, 3, 4, 5].filter((d) => d !== day);
    update([
      ...rows.filter((r) => !targets.includes(r.dayOfWeek)),
      ...targets.flatMap((d) => src.map((r) => ({ ...r, key: nextKey(), dayOfWeek: d }))),
    ]);
    toast(`${WEEKDAY_LABELS[day]}曜日の設定を平日にコピーしました（保存してください）`);
  }

  function applyPreset(kind: "weeknights" | "everyNight" | "clear") {
    if (kind === "clear") return update([]);
    const days = kind === "weeknights" ? [1, 2, 3, 4, 5] : DAY_ORDER;
    update(days.map((d) => ({ key: nextKey(), dayOfWeek: d, startMinute: 20 * 60, endMinute: 24 * 60 })));
  }

  function save() {
    if (hasError) {
      toast.error("時間帯の重なり・終了時刻を確認してください");
      return;
    }
    start(async () => {
      const res = await saveWeeklyScheduleAction(rows.map(({ dayOfWeek, startMinute, endMinute }) => ({ dayOfWeek, startMinute, endMinute })));
      if (!res.ok) {
        toast.error(res.message ?? "保存できませんでした");
        return;
      }
      setDirty(false);
      toast.success("毎週の受付時間を保存しました");
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <span className="self-center text-xs text-muted-foreground">かんたん設定：</span>
        <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => applyPreset("weeknights")}>
          平日 20〜24時
        </Button>
        <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => applyPreset("everyNight")}>
          毎日 20〜24時
        </Button>
        <Button type="button" variant="ghost" size="sm" className="rounded-full text-muted-foreground" onClick={() => applyPreset("clear")}>
          すべてクリア
        </Button>
      </div>

      <ul className="divide-y divide-border/70 rounded-xl border border-border/80">
        {DAY_ORDER.map((d) => {
          const dayRows = rows.filter((r) => r.dayOfWeek === d).sort((a, b) => a.startMinute - b.startMinute);
          return (
            <li key={d} className="grid gap-2 p-3 sm:grid-cols-[3rem_1fr] sm:items-start">
              <div className="flex items-center justify-between sm:block">
                <p className={cn("font-heading text-base font-bold", d === 0 && "text-destructive", d === 6 && "text-primary")}>{WEEKDAY_LABELS[d]}</p>
                <div className="flex gap-1 sm:hidden">
                  {dayRows.length > 0 && d >= 1 && d <= 5 && (
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => copyToWeekdays(d)} aria-label={`${WEEKDAY_LABELS[d]}曜日の設定を平日にコピー`}>
                      <Copy aria-hidden />
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid gap-2">
                {dayRows.length === 0 && <p className="py-1.5 text-sm text-muted-foreground">受付なし</p>}
                {dayRows.map((r) => {
                  const error = invalid.has(r.key) ? "終了時刻は開始時刻より後にしてください" : overlapping.has(r.key) ? "時間帯が重なっています" : null;
                  return (
                    <div key={r.key}>
                      <div className="flex items-center gap-2">
                        <NativeSelect
                          className="flex-1"
                          aria-label={`${WEEKDAY_LABELS[d]}曜日の開始時刻`}
                          value={r.startMinute}
                          aria-invalid={!!error}
                          onChange={(e) => update(rows.map((x) => (x.key === r.key ? { ...x, startMinute: Number(e.target.value) } : x)))}
                        >
                          {withValue(START_OPTIONS, r.startMinute).map((m) => (
                            <option key={m} value={m}>
                              {hhmm(m)}
                            </option>
                          ))}
                        </NativeSelect>
                        <span className="text-sm text-muted-foreground">〜</span>
                        <NativeSelect
                          className="flex-1"
                          aria-label={`${WEEKDAY_LABELS[d]}曜日の終了時刻`}
                          value={r.endMinute}
                          aria-invalid={!!error}
                          onChange={(e) => update(rows.map((x) => (x.key === r.key ? { ...x, endMinute: Number(e.target.value) } : x)))}
                        >
                          {withValue(END_OPTIONS, r.endMinute).map((m) => (
                            <option key={m} value={m}>
                              {hhmm(m)}
                            </option>
                          ))}
                        </NativeSelect>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => update(rows.filter((x) => x.key !== r.key))}
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`${WEEKDAY_LABELS[d]}曜日 ${hhmm(r.startMinute)}〜${hhmm(r.endMinute)} を削除`}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                      {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
                    </div>
                  );
                })}
                <div className="flex flex-wrap gap-1">
                  <Button type="button" variant="ghost" size="sm" className="w-fit text-primary" onClick={() => add(d)} disabled={rows.length >= 50}>
                    <Plus aria-hidden />
                    時間帯を追加
                  </Button>
                  {dayRows.length > 0 && d >= 1 && d <= 5 && (
                    <Button type="button" variant="ghost" size="sm" className="hidden w-fit text-muted-foreground sm:inline-flex" onClick={() => copyToWeekdays(d)}>
                      <Copy aria-hidden />
                      平日にコピー
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 flex items-center gap-3 md:bottom-4">
        <Button type="button" size="lg" onClick={save} disabled={pending || !dirty} className="w-full rounded-full shadow-lift md:w-auto md:px-8">
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          {dirty ? "受付時間を保存する" : "保存済み"}
        </Button>
      </div>
    </div>
  );
}
