"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarOff, CalendarPlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/common/native-select";
import { EmptyState } from "@/components/common/empty-state";
import { addDateOverrideAction, deleteScheduleAction } from "@/app/(site)/creator/actions";
import { WEEKDAY_LABELS } from "@/domain/slots";
import { jstDayOfWeek, jstToUtc, minutesToHHMM } from "@/domain/time";
import { cn } from "@/lib/utils";

export interface OverrideItem {
  id: string;
  date: string;
  startMinute: number;
  endMinute: number;
  isAvailable: boolean;
}

const STEP = 30;
const START_OPTIONS = Array.from({ length: 1440 / STEP }, (_, i) => i * STEP);
const END_OPTIONS = Array.from({ length: 1440 / STEP }, (_, i) => (i + 1) * STEP);
const hhmm = (m: number) => (m === 1440 ? "24:00" : minutesToHHMM(m));

function dateLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日（${WEEKDAY_LABELS[jstDayOfWeek(jstToUtc(date, 12 * 60))]}）`;
}

export function DateOverrides({ items, minDate, maxDate }: { items: OverrideItem[]; minDate: string; maxDate: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"off" | "extra">("off");
  const [date, setDate] = useState("");
  const [allDay, setAllDay] = useState(true);
  const [startMinute, setStart] = useState(20 * 60);
  const [endMinute, setEnd] = useState(22 * 60);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!date) return setError("日付を選択してください");
    const range = mode === "off" && allDay ? { startMinute: 0, endMinute: 1440 } : { startMinute, endMinute };
    if (range.endMinute <= range.startMinute) return setError("終了時刻は開始時刻より後にしてください");
    start(async () => {
      const res = await addDateOverrideAction({ date, ...range, isAvailable: mode === "extra" });
      if (!res.ok) {
        setError(res.fieldErrors?.date ?? res.message);
        return;
      }
      toast.success(mode === "off" ? `${dateLabel(date)}をお休みに設定しました` : `${dateLabel(date)}の受付時間を追加しました`);
      setDate("");
      router.refresh();
    });
  }

  async function remove(id: string) {
    setRemoving(id);
    const res = await deleteScheduleAction(id);
    setRemoving(null);
    if (!res.ok) {
      toast.error(res.message ?? "削除できませんでした");
      return;
    }
    toast.success("削除しました");
    router.refresh();
  }

  const sorted = [...items].sort((a, b) => (a.date === b.date ? a.startMinute - b.startMinute : a.date < b.date ? -1 : 1));

  return (
    <div className="grid gap-5">
      <form onSubmit={submit} className="grid gap-3 rounded-xl bg-secondary p-4" noValidate>
        <div role="radiogroup" aria-label="登録する内容" className="grid grid-cols-2 gap-1 rounded-full bg-white p-1">
          {(
            [
              ["off", "お休みにする", CalendarOff],
              ["extra", "受付時間を指定", CalendarPlus],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                "inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-colors",
                mode === value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {mode === "off"
            ? "指定した日（または時間帯）は、毎週の受付時間があっても予約を受け付けません。"
            : "指定した日は、毎週の受付時間の代わりにここで指定した時間で予約を受け付けます。"}
        </p>
        <label className="grid gap-1.5 text-sm">
          <span className="font-bold">日付</span>
          <Input type="date" value={date} min={minDate} max={maxDate} onChange={(e) => setDate(e.target.value)} aria-invalid={!!error && !date} />
        </label>
        {mode === "off" && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            終日お休み
          </label>
        )}
        {(mode === "extra" || !allDay) && (
          <div className="flex items-center gap-2">
            <NativeSelect className="flex-1" aria-label="開始時刻" value={startMinute} onChange={(e) => setStart(Number(e.target.value))}>
              {START_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {hhmm(m)}
                </option>
              ))}
            </NativeSelect>
            <span className="text-sm text-muted-foreground">〜</span>
            <NativeSelect className="flex-1" aria-label="終了時刻" value={endMinute} onChange={(e) => setEnd(Number(e.target.value))}>
              {END_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {hhmm(m)}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending} className="rounded-full">
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          登録する
        </Button>
      </form>

      {sorted.length === 0 ? (
        <EmptyState icon={CalendarOff} title="登録された日付の設定はありません" description="お休みの日や、特別に受付する日を登録できます。" className="py-6" />
      ) : (
        <ul className="divide-y divide-border/70 rounded-xl border border-border/80">
          {sorted.map((o) => (
            <li key={o.id} className="flex items-center gap-3 p-3">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", o.isAvailable ? "bg-success-soft text-success" : "bg-danger-soft text-destructive")}>
                {o.isAvailable ? <CalendarPlus className="size-4" aria-hidden /> : <CalendarOff className="size-4" aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{dateLabel(o.date)}</p>
                <p className="text-xs text-muted-foreground tabular">
                  {o.isAvailable ? "受付：" : "お休み："}
                  {o.startMinute === 0 && o.endMinute === 1440 ? "終日" : `${hhmm(o.startMinute)}〜${hhmm(o.endMinute)}`}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => remove(o.id)}
                disabled={removing === o.id}
                className="text-muted-foreground hover:text-destructive"
                aria-label={`${dateLabel(o.date)}の設定を削除`}
              >
                {removing === o.id ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
