"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarCheck, CalendarClock, ChevronLeft, ChevronRight, Clock, Info, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { WEEKDAY_LABELS } from "@/domain/slots";
import { addDays, jstDateString, jstDayOfWeek, jstToUtc } from "@/domain/time";
import { shortDateTimeJa, timeJa, yen } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Slot {
  start: string;
  end: string;
}

interface Props {
  creator: { id: string; slug: string; displayName: string; pricePerMinute: number };
  durations: number[];
  today: string;
  maxAdvanceDays: number;
  minLeadMinutes: number;
  requiresApproval: boolean;
  freeCancelHours: number;
  joinWindowMinutes: number;
}

const DAYS_PER_PAGE = 7;

function dow(date: string): number {
  return jstDayOfWeek(jstToUtc(date, 12 * 60));
}

function leadLabel(minutes: number): string {
  if (minutes % 1440 === 0 && minutes >= 1440) return `${minutes / 1440}日`;
  if (minutes % 60 === 0) return `${minutes / 60}時間`;
  return `${minutes}分`;
}

export function BookingClient(p: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [duration, setDuration] = useState(() => (p.durations.includes(30) ? 30 : (p.durations[0] ?? 30)));
  const [page, setPage] = useState(0);
  // Results are keyed by the request that produced them, so a stale response is never shown and
  // nothing has to be reset synchronously when the week / duration changes (slots === null → loading).
  const [loaded, setLoaded] = useState<{ key: string; slots: Slot[] | null; error: string | null } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ status: string; slot: Slot } | null>(null);

  const lastDate = addDays(p.today, p.maxAdvanceDays);
  const from = addDays(p.today, page * DAYS_PER_PAGE);
  const dates = useMemo(() => Array.from({ length: DAYS_PER_PAGE }, (_, i) => addDays(from, i)).filter((d) => d <= lastDate), [from, lastDate]);
  const hasNext = addDays(from, DAYS_PER_PAGE) <= lastDate;

  const requestKey = `${p.creator.id}|${from}|${duration}|${reloadKey}`;
  const current = loaded?.key === requestKey ? loaded : null;
  const slots = current?.slots ?? null;
  const loadError = current?.error ?? null;

  useEffect(() => {
    const ctrl = new AbortController();
    const qs = new URLSearchParams({ creatorId: p.creator.id, from, days: String(DAYS_PER_PAGE), duration: String(duration) });
    api<{ slots: Slot[] }>(`/api/reservations?${qs.toString()}`, { signal: ctrl.signal })
      .then((res) => setLoaded({ key: requestKey, slots: res.slots, error: null }))
      .catch((e) => {
        if ((e as Error).name === "AbortError") return;
        setLoaded({ key: requestKey, slots: null, error: errorMessage(e) });
      });
    return () => ctrl.abort();
  }, [p.creator.id, from, duration, requestKey]);

  const byDate = useMemo(() => {
    const map = new Map<string, Slot[]>();
    for (const s of slots ?? []) {
      const d = jstDateString(new Date(s.start));
      map.set(d, [...(map.get(d) ?? []), s]);
    }
    return map;
  }, [slots]);

  // Keep a sensible date selected: the chosen one if it still has slots, else the first day with availability.
  const activeDate = selectedDate && dates.includes(selectedDate) ? selectedDate : (dates.find((d) => (byDate.get(d)?.length ?? 0) > 0) ?? dates[0] ?? null);
  const daySlots = activeDate ? (byDate.get(activeDate) ?? []) : [];
  const selectedStillValid = selected && slots?.some((s) => s.start === selected.start);
  const chosen = selectedStillValid ? selected : null;
  const estimate = p.creator.pricePerMinute * duration;

  async function submit() {
    if (!chosen) return;
    setSubmitting(true);
    try {
      const res = await api<{ id: string; status: string }>("/api/reservations", {
        body: { creatorId: p.creator.id, startAt: chosen.start, durationMinutes: duration, message: message.trim() || null },
      });
      setDone({ status: res.status, slot: chosen });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.push(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      toast.error(errorMessage(e));
      if (e instanceof ApiError && e.code === "slot_unavailable") {
        setSelected(null);
        setReloadKey((k) => k + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    const pending = done.status === "pending";
    return (
      <div className="rounded-3xl border border-border/80 bg-white p-6 text-center shadow-lift">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-brand-gradient text-white shadow-sm">
          {pending ? <Send className="size-7" aria-hidden /> : <CalendarCheck className="size-8" aria-hidden />}
        </span>
        <h2 className="mt-4 text-xl font-bold">{pending ? "予約申請を送信しました" : "予約が確定しました"}</h2>
        <p className="mt-2 font-heading text-lg font-bold text-primary tabular">
          {shortDateTimeJa(done.slot.start)}〜{timeJa(done.slot.end)}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          {pending
            ? `${p.creator.displayName}さんが承認すると予約が確定し、お知らせでお届けします。開始時刻までに承認されなかった場合は自動的にキャンセルされます。`
            : `開始${p.joinWindowMinutes}分前から、マイページの予約一覧から通話を開始できます。`}
        </p>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <Button asChild size="lg" className="rounded-full">
            <Link href="/mypage/reservations">予約一覧を見る</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="rounded-full">
            <Link href={`/creators/${p.creator.slug}`}>プロフィールに戻る</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <section aria-labelledby="duration-title" className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
        <h2 id="duration-title" className="mb-3 flex items-center gap-1.5 text-sm font-bold">
          <Clock className="size-4 text-primary" aria-hidden />
          通話時間
        </h2>
        <div role="radiogroup" aria-labelledby="duration-title" className="flex flex-wrap gap-2">
          {p.durations.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={duration === m}
              onClick={() => {
                setDuration(m);
                setSelected(null);
              }}
              className={cn(
                "h-11 min-w-20 flex-1 rounded-full border px-4 text-sm font-bold transition-colors sm:flex-none",
                duration === m ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-white hover:border-brand/50",
              )}
            >
              {m}分
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          料金の目安：最大 <strong className="text-foreground tabular">{yen(estimate)}</strong>（{p.creator.pricePerMinute.toLocaleString("ja-JP")}円/分 × {duration}分）
        </p>
      </section>

      <section aria-labelledby="date-title" className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="date-title" className="flex items-center gap-1.5 text-sm font-bold">
            <CalendarClock className="size-4 text-primary" aria-hidden />
            日時を選ぶ
          </h2>
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPage((n) => Math.max(0, n - 1))} disabled={page === 0} aria-label="前の週">
              <ChevronLeft aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPage((n) => n + 1)} disabled={!hasNext} aria-label="次の週">
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>

        <div role="radiogroup" aria-label="日付" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-none">
          {dates.map((d) => {
            const count = byDate.get(d)?.length ?? 0;
            const w = dow(d);
            const [, m, day] = d.split("-").map(Number);
            const active = d === activeDate;
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSelectedDate(d)}
                disabled={slots !== null && count === 0}
                className={cn(
                  "grid min-w-[3.25rem] flex-1 shrink-0 justify-items-center gap-0.5 rounded-xl border px-1 py-2 transition-colors disabled:opacity-40",
                  active ? "border-primary bg-brand-soft" : "border-border/80 bg-white hover:border-brand/50",
                )}
              >
                <span className={cn("text-[11px]", w === 0 ? "text-destructive" : w === 6 ? "text-primary" : "text-muted-foreground")}>{WEEKDAY_LABELS[w]}</span>
                <span className="font-heading text-base leading-none font-bold tabular">{day}</span>
                <span className="text-[10px] text-muted-foreground tabular">{m}月</span>
                <span className={cn("mt-0.5 size-1.5 rounded-full", count > 0 ? "bg-success" : "bg-transparent")} aria-hidden />
                <span className="sr-only">{count > 0 ? `空き${count}枠` : "空きなし"}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 min-h-24" aria-live="polite">
          {loadError ? (
            <div className="grid justify-items-center gap-2 rounded-xl bg-danger-soft p-4 text-center text-sm text-destructive">
              {loadError}
              <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => setReloadKey((k) => k + 1)}>
                再読み込み
              </Button>
            </div>
          ) : slots === null ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="読み込み中">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="h-11 animate-pulse rounded-xl bg-secondary" />
              ))}
            </div>
          ) : slots.length === 0 ? (
            <div className="rounded-xl bg-secondary p-4 text-center text-sm text-muted-foreground">
              この期間に予約できる時間はありません。
              {hasNext && (
                <button type="button" onClick={() => setPage((n) => n + 1)} className="ml-1 font-bold text-primary underline">
                  次の週を見る
                </button>
              )}
            </div>
          ) : daySlots.length === 0 ? (
            <p className="rounded-xl bg-secondary p-4 text-center text-sm text-muted-foreground">この日に予約できる時間はありません。</p>
          ) : (
            <div role="radiogroup" aria-label="開始時刻" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {daySlots.map((s) => {
                const on = chosen?.start === s.start;
                return (
                  <button
                    key={s.start}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setSelected(s)}
                    className={cn(
                      "h-11 rounded-xl border text-sm font-bold tabular transition-colors",
                      on ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-white hover:border-brand/50 hover:bg-brand-soft/60",
                    )}
                  >
                    {timeJa(s.start)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          日本時間で表示しています。開始{leadLabel(p.minLeadMinutes)}前まで、{p.maxAdvanceDays}日先まで予約できます。
        </p>
      </section>

      <section aria-labelledby="message-title" className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
        <label htmlFor="booking-message" id="message-title" className="text-sm font-bold">
          {p.creator.displayName}さんへのメッセージ<span className="ml-1 text-xs font-normal text-muted-foreground">任意</span>
        </label>
        <Textarea
          id="booking-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={500}
          rows={3}
          className="mt-2 bg-white"
          placeholder="話したいことや、はじめましての一言など（連絡先の記載はご遠慮ください）"
        />
        <p className="mt-1 text-right text-xs text-muted-foreground tabular">{message.length} / 500</p>
      </section>

      <ul className="grid gap-1.5 rounded-2xl bg-secondary p-4 text-xs text-muted-foreground">
        <li className="flex gap-1.5">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          予約の時点では料金は発生しません。通話料金は当日、実際に話した時間（1分単位・切り上げ）の分だけ請求されます。
        </li>
        <li className="flex gap-1.5">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {p.requiresApproval ? "出品者が承認すると予約が確定します。" : "申し込みと同時に予約が確定します。"}
          開始{p.joinWindowMinutes}分前から通話を開始できます。
        </li>
        <li className="flex gap-1.5">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          開始{p.freeCancelHours}時間前を過ぎてからのキャンセルは「直前キャンセル」として記録されます。連絡のない不参加が続くと、予約機能をご利用いただけなくなります。
        </li>
      </ul>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgb(76_56_168/0.25)] backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <div className="min-w-0 flex-1">
            {chosen ? (
              <>
                <p className="truncate text-sm font-bold tabular">
                  {shortDateTimeJa(chosen.start)}〜{timeJa(chosen.end)}
                </p>
                <p className="text-xs text-muted-foreground tabular">
                  {duration}分・最大{yen(estimate)}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">日時を選択してください</p>
            )}
          </div>
          <Button type="button" size="lg" className="shrink-0 rounded-full px-6" disabled={!chosen || submitting} onClick={submit}>
            {submitting ? <Loader2 className="animate-spin" aria-hidden /> : <CalendarCheck aria-hidden />}
            {p.requiresApproval ? "予約を申請する" : "予約を確定する"}
          </Button>
        </div>
      </div>
    </div>
  );
}
