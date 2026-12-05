import type { Reading } from '../lib/types';

const COLORS: Record<Reading['signal']['quality'], string> = {
  excelente: 'bg-emerald-500',
  bom: 'bg-emerald-500',
  regular: 'bg-amber-500',
  fraco: 'bg-rose-500',
};

export function SignalIndicator({ signal, rssi }: { signal: Reading['signal'] | null; rssi: number | null }) {
  const bars = signal?.bars ?? 0;
  const color = signal ? COLORS[signal.quality] : 'bg-slate-300';

  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-5 items-end gap-[3px]" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={`w-1.5 rounded-sm transition-colors ${i <= bars ? color : 'bg-slate-200'}`}
            style={{ height: `${i * 25}%` }}
          />
        ))}
      </div>
      <div className="leading-tight">
        <div className="text-sm font-semibold text-slate-800 first-letter:uppercase">{signal?.quality ?? 'Sem sinal'}</div>
        {rssi != null && <div className="text-xs tabular-nums text-slate-500">{rssi} dBm</div>}
      </div>
    </div>
  );
}
