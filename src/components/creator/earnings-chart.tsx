"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";

export interface DailyPoint {
  day: string; // YYYY-MM-DD (JST)
  gross: number;
  net: number;
  calls: number;
}

function shortDay(day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `${m}/${d}`;
}

function compactYen(v: number): string {
  if (v >= 10000) return `${Math.round(v / 1000) / 10}万`;
  return v.toLocaleString("ja-JP");
}

function ChartTooltip({ active, payload }: Partial<TooltipContentProps<number, string>>) {
  const p = active && payload?.[0]?.payload ? (payload[0].payload as DailyPoint) : null;
  if (!p) return null;
  return (
    <div className="rounded-xl border border-border/80 bg-white px-3 py-2 text-xs shadow-lift">
      <p className="font-bold">{shortDay(p.day)}</p>
      <p className="mt-1 flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-brand" aria-hidden />
        報酬 <strong className="tabular">{p.net.toLocaleString("ja-JP")}円</strong>
      </p>
      <p className="text-muted-foreground tabular">
        通話料金 {p.gross.toLocaleString("ja-JP")}円・{p.calls}件
      </p>
    </div>
  );
}

/** Daily net earnings (single series, brand colour). Days without earnings are shown as zero. */
export function EarningsChart({ data }: { data: DailyPoint[] }) {
  const hasData = data.some((d) => d.net > 0 || d.gross > 0);
  const nonZero = data.filter((d) => d.calls > 0);
  return (
    <div>
      <div className="h-56 w-full" role="img" aria-label={`過去${data.length}日間の日別報酬の棒グラフ`}>
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="day"
                tickFormatter={shortDay}
                interval="preserveStartEnd"
                minTickGap={24}
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                width={44}
                tickFormatter={compactYen}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <Tooltip cursor={{ fill: "var(--brand-soft)" }} content={<ChartTooltip />} />
              <Bar dataKey="net" name="報酬" fill="var(--brand)" radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center rounded-xl bg-secondary text-sm text-muted-foreground">この期間の売上はまだありません</div>
        )}
      </div>
      {nonZero.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-primary">表で見る</summary>
          <table className="mt-2 w-full text-xs">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="py-1.5 font-medium">日付</th>
                <th scope="col" className="py-1.5 text-right font-medium">通話</th>
                <th scope="col" className="py-1.5 text-right font-medium">通話料金</th>
                <th scope="col" className="py-1.5 text-right font-medium">報酬</th>
              </tr>
            </thead>
            <tbody>
              {nonZero.map((d) => (
                <tr key={d.day} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="py-1.5 text-left font-normal tabular">{shortDay(d.day)}</th>
                  <td className="py-1.5 text-right tabular">{d.calls}件</td>
                  <td className="py-1.5 text-right tabular">{d.gross.toLocaleString("ja-JP")}円</td>
                  <td className="py-1.5 text-right font-bold tabular">{d.net.toLocaleString("ja-JP")}円</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
