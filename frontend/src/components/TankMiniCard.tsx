import { AlertTriangle, WifiOff } from 'lucide-react';
import { href } from '../hooks/useRoute';
import { fmtLiters, timeAgo } from '../lib/format';
import type { DeviceWithReading } from '../lib/types';
import { TankVisual } from './TankVisual';

/** Cartão compacto de uma caixa na visão geral do condomínio. */
export function TankMiniCard({ device }: { device: DeviceWithReading }) {
  const level = device.reading?.level_percent ?? null;
  const critical = level != null && level <= 20;

  return (
    <a
      href={href({ name: 'device', id: device.device_id })}
      className={`group flex flex-col rounded-2xl border bg-white p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-sky-500 sm:p-4 ${
        critical ? 'border-rose-200' : 'border-slate-200/80'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 truncate text-sm font-semibold text-slate-900 group-hover:text-sky-700">{device.name}</h3>
        <span
          className={`mt-1 size-2.5 shrink-0 rounded-full ${device.online ? 'bg-emerald-500' : 'bg-slate-300'}`}
          title={device.online ? 'Online' : 'Offline'}
        />
      </div>

      <div className="my-2.5">
        <TankVisual level={level} compact />
      </div>

      <div className="mt-auto text-center">
        <div className="text-sm font-semibold tabular-nums text-slate-800">
          {device.reading ? fmtLiters(device.reading.volume_liters) : '—'}
        </div>
        <div className="text-xs text-slate-500">de {fmtLiters(device.max_volume_liters)}</div>
      </div>

      {(!device.online || critical) && (
        <div
          className={`mt-2.5 flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
            critical ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {critical ? <AlertTriangle className="size-3.5" /> : <WifiOff className="size-3.5" />}
          {critical ? 'Nível crítico' : device.last_seen_at ? `Sem sinal ${timeAgo(device.last_seen_at)}` : 'Aguardando sensor'}
        </div>
      )}
    </a>
  );
}
