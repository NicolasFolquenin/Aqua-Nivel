import { Clock, Ruler, Settings2, Wifi } from 'lucide-react';
import { fmtLiters, fmtNumber, levelTone, timeAgo } from '../lib/format';
import type { LatestResponse } from '../lib/types';
import { SignalIndicator } from './SignalIndicator';
import { StatusBadge } from './StatusBadge';
import { TankVisual } from './TankVisual';

interface Props {
  latest: LatestResponse | undefined;
  /** Só para administradores: abre a edição da caixa. */
  onConfigure?: () => void;
}

export function TankCard({ latest, onConfigure }: Props) {
  if (!latest) return <TankCardSkeleton />;

  const { device, reading, online } = latest;
  const tone = levelTone(reading?.level_percent);

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-slate-900">{device.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <StatusBadge online={online} />
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Clock className="size-3.5" />
              {timeAgo(device.last_seen_at)}
            </span>
          </div>
        </div>
        {onConfigure && (
        <button
          type="button"
          onClick={onConfigure}
          className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-sky-500"
          aria-label="Configurar caixa d'água"
          title="Configurar"
        >
          <Settings2 className="size-5" />
        </button>
        )}
      </header>

      <div className="mt-6">
        <TankVisual level={reading?.level_percent ?? null} />
      </div>

      <div className="mt-6 text-center">
        {reading ? (
          <>
            <div className="text-3xl font-bold tabular-nums tracking-tight text-slate-900">
              {fmtLiters(reading.volume_liters)}
            </div>
            <div className="mt-0.5 text-sm text-slate-500">de {fmtLiters(device.max_volume_liters)}</div>
            <span className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${tone.badge}`}>
              {tone.label}
            </span>
          </>
        ) : (
          <p className="text-sm text-slate-500">
            Aguardando a primeira leitura do sensor.
            <br />
            Capacidade cadastrada: {fmtLiters(device.max_volume_liters)}
          </p>
        )}
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-100 pt-5">
        <div>
          <dt className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-500">
            <Wifi className="size-3.5" /> Sinal Wi-Fi
          </dt>
          <dd>
            <SignalIndicator signal={online ? (reading?.signal ?? null) : null} rssi={online ? (reading?.rssi ?? null) : null} />
          </dd>
        </div>
        <div>
          <dt className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-500">
            <Ruler className="size-3.5" /> Altura da água
          </dt>
          <dd className="text-sm font-semibold tabular-nums text-slate-800">
            {reading ? `${fmtNumber(reading.water_height_cm)} cm` : '—'}
            <span className="block text-xs font-normal text-slate-500">
              de {fmtNumber(device.usable_height_cm)} cm úteis
            </span>
          </dd>
        </div>
      </dl>
    </section>
  );
}

function TankCardSkeleton() {
  return (
    <section className="animate-pulse rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
      <div className="h-5 w-40 rounded bg-slate-200" />
      <div className="mt-3 h-4 w-28 rounded bg-slate-100" />
      <div className="mx-auto mt-6 aspect-[3/4] w-full max-w-[220px] rounded-[2.25rem] bg-slate-100" />
      <div className="mx-auto mt-6 h-8 w-32 rounded bg-slate-200" />
      <div className="mx-auto mt-2 h-4 w-20 rounded bg-slate-100" />
    </section>
  );
}
