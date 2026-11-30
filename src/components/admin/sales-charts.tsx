"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface SalesPoint {
  /** Bucket start date (YYYY-MM-DD). */
  key: string;
  label: string;
  gmv: number;
  fee: number;
  count: number;
}

const compact = new Intl.NumberFormat("ja-JP", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("ja-JP");

function axisTick(v: number): string {
  return Math.abs(v) >= 10000 ? compact.format(v) : full.format(v);
}

const axisProps = {
  tick: { fill: "var(--muted-foreground)", fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: "var(--border)" },
} as const;

const tooltipProps = {
  contentStyle: {
    borderRadius: 12,
    border: "1px solid var(--border)",
    boxShadow: "var(--shadow-card)",
    fontSize: 12,
    color: "var(--foreground)",
  },
  labelStyle: { fontWeight: 700, color: "var(--foreground)" },
  itemStyle: { color: "var(--foreground)" },
  cursor: { fill: "var(--secondary)" },
} as const;

/** Revenue (two yen series on one axis) and payment count (separate chart — never a dual axis). */
export function SalesCharts({ data }: { data: SalesPoint[] }) {
  const empty = data.every((d) => d.gmv === 0 && d.count === 0);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <figure className="min-w-0 lg:col-span-2">
        <figcaption className="mb-2 text-sm font-bold">売上の推移（円）</figcaption>
        <div className="relative h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" {...axisProps} minTickGap={16} />
              <YAxis {...axisProps} axisLine={false} width={56} tickFormatter={axisTick} />
              <Tooltip {...tooltipProps} formatter={(v) => `${full.format(Number(v ?? 0))}円`} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--foreground)" }} />
              <Bar dataKey="gmv" name="流通総額" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
              <Line
                dataKey="fee"
                name="運営収益"
                type="monotone"
                stroke="var(--chart-2)"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={false}
                activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
          {empty && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">この期間の売上はありません</p>}
        </div>
      </figure>
      <figure className="min-w-0">
        <figcaption className="mb-2 text-sm font-bold">確定した決済件数</figcaption>
        <div className="relative h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" {...axisProps} minTickGap={16} />
              <YAxis {...axisProps} axisLine={false} width={40} allowDecimals={false} tickFormatter={axisTick} />
              <Tooltip {...tooltipProps} formatter={(v) => `${full.format(Number(v ?? 0))}件`} />
              <Bar dataKey="count" name="決済件数" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </figure>
    </div>
  );
}
