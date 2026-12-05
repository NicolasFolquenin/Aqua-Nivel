import { ArrowDownToLine, ArrowUpToLine, Droplet, LineChart as LineChartIcon } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtDateTime, fmtHour, fmtLiters, fmtPercent, fmtWeekday } from '../lib/format';
import type { HistoryRange, HistoryResponse } from '../lib/types';

interface Props {
  history: HistoryResponse | undefined;
  loading: boolean;
  range: HistoryRange;
  onRangeChange: (r: HistoryRange) => void;
}

interface ChartPoint {
  ts: number;
  level: number | null;
  volume: number | null;
  min: number | null;
  max: number | null;
}

const RANGES: { value: HistoryRange; label: string }[] = [
  { value: '24h', label: '24 horas' },
  { value: '7d', label: '7 dias' },
];

const HOUR = 3_600_000;

export function HistoryCard({ history, loading, range, onRangeChange }: Props) {
  const points = useMemo<ChartPoint[]>(
    () =>
      (history?.points ?? []).map((p) => ({
        ts: Date.parse(p.timestamp),
        level: p.level_percent,
        volume: p.volume_liters,
        min: p.min_level_percent,
        max: p.max_level_percent,
      })),
    [history],
  );

  const stats = useMemo(() => summarize(points), [points]);
  const ticks = useMemo(() => buildTicks(points, range), [points, range]);
  const hasData = stats !== null;

  return (
    <section className="flex min-w-0 flex-col rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Histórico do nível</h2>
          <p className="text-sm text-slate-500">Média por hora</p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Período">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              role="tab"
              aria-selected={range === r.value}
              onClick={() => onRangeChange(r.value)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
                range === r.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      <div className={`relative mt-5 h-64 transition-opacity sm:h-80 ${loading && history ? 'opacity-60' : ''}`}>
        {!history ? (
          <div className="size-full animate-pulse rounded-2xl bg-slate-100" />
        ) : !hasData ? (
          <div className="flex size-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-200 text-slate-400">
            <LineChartIcon className="size-8" />
            <p className="text-sm">Sem leituras neste período</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart key={range} data={points} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id="levelFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 4" />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                ticks={ticks}
                tickFormatter={range === '24h' ? fmtHour : fmtWeekday}
                tick={{ fontSize: 12, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fontSize: 12, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip
                cursor={{ stroke: '#94a3b8', strokeDasharray: '4 4' }}
                content={({ active, payload }) => (
                  <ChartTooltip active={active} point={payload?.[0]?.payload as ChartPoint | undefined} />
                )}
              />
              <Area
                type="monotone"
                dataKey="level"
                stroke="#0284c7"
                strokeWidth={2.5}
                fill="url(#levelFill)"
                connectNulls={false}
                isAnimationActive
                animationDuration={700}
                dot={false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff', fill: '#0284c7' }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-100 pt-5">
        <Stat icon={<ArrowDownToLine className="size-3.5" />} label="Mínimo" value={stats ? fmtPercent(stats.min) : '—'} />
        <Stat icon={<ArrowUpToLine className="size-3.5" />} label="Máximo" value={stats ? fmtPercent(stats.max) : '—'} />
        <Stat
          icon={<Droplet className="size-3.5" />}
          label="Consumo estimado"
          value={stats ? fmtLiters(stats.consumption) : '—'}
          hint="Soma das quedas de volume entre as médias horárias. Subestima quando a caixa enche e esvazia na mesma hora."
        />
      </dl>
    </section>
  );
}

function Stat({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div title={hint}>
      <dt className="flex items-start gap-1 text-xs leading-tight font-medium text-slate-500">
        <span className="mt-px shrink-0">{icon}</span>
        <span>{label}</span>
      </dt>
      <dd className="mt-1 text-base font-semibold tabular-nums text-slate-900 sm:text-lg">{value}</dd>
    </div>
  );
}

function ChartTooltip({ active, point }: { active?: boolean; point?: ChartPoint }) {
  if (!active || !point || point.level == null) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-sm shadow-lg backdrop-blur">
      <div className="text-xs capitalize text-slate-500">{fmtDateTime(point.ts)}</div>
      <div className="mt-1 font-semibold text-slate-900">
        {fmtPercent(point.level)} · {fmtLiters(point.volume ?? 0)}
      </div>
      {point.min != null && point.max != null && point.max - point.min >= 1 && (
        <div className="text-xs text-slate-500">
          variou de {fmtPercent(point.min)} a {fmtPercent(point.max)}
        </div>
      )}
    </div>
  );
}

function summarize(points: ChartPoint[]) {
  const valid = points.filter((p): p is ChartPoint & { level: number; volume: number } => p.level != null && p.volume != null);
  if (valid.length === 0) return null;

  let consumption = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!.volume;
    const curr = points[i]!.volume;
    if (prev != null && curr != null && curr < prev) consumption += prev - curr;
  }

  return {
    min: Math.min(...valid.map((p) => p.min ?? p.level)),
    max: Math.max(...valid.map((p) => p.max ?? p.level)),
    consumption,
  };
}

/** Marcações do eixo X: a cada 4 h (24h) ou à meia-noite local de cada dia (7d). */
function buildTicks(points: ChartPoint[], range: HistoryRange): number[] {
  if (points.length === 0) return [];
  const first = points[0]!.ts;
  const last = points[points.length - 1]!.ts;
  const ticks: number[] = [];

  for (let t = first; t <= last; t += HOUR) {
    const d = new Date(t);
    if (range === '24h' ? d.getHours() % 4 === 0 : d.getHours() === 0) ticks.push(t);
  }
  return ticks;
}
