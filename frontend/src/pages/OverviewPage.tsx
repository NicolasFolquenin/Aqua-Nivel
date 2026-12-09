import { AlertTriangle, Building2, ChevronDown, Droplets, MapPin, Settings, Wifi } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { NotificationsPrompt } from '../components/NotificationsModal';
import { TankMiniCard } from '../components/TankMiniCard';
import { useAuth } from '../hooks/useAuth';
import { UNASSIGNED_ID, useCondominiums } from '../hooks/useCondominiums';
import { usePolling } from '../hooks/usePolling';
import { href } from '../hooks/useRoute';
import { api } from '../lib/api';
import { fmtLiters, fmtPercent } from '../lib/format';
import { groupByKind, kindInfo } from '../lib/places';
import type { Condominium, DeviceWithReading } from '../lib/types';
import { ConnectionError, EmptyState, PageSkeleton } from './states';

export function OverviewPage() {
  const { isAdmin } = useAuth();
  const condos = useCondominiums(isAdmin);

  if (!condos.data && condos.error) return <ConnectionError message={condos.error.message} onRetry={condos.refresh} />;
  if (!condos.data) return <PageSkeleton />;

  if (!condos.current) {
    return isAdmin ? (
      <EmptyState
        icon={<Building2 className="size-7" />}
        title="Nenhum local cadastrado"
        text="Cadastre o primeiro condomínio, edifício ou residência e as caixas d'água dele na área de administração."
        action={
          <a href={href({ name: 'admin', tab: 'condominios' })} className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700">
            <Settings className="size-4" /> Ir para administração
          </a>
        }
      />
    ) : (
      <EmptyState
        icon={<Building2 className="size-7" />}
        title="Nenhum local liberado"
        text="Seu acesso ainda não foi vinculado a nenhum local. Fale com o responsável pela instalação."
      />
    );
  }

  return (
    <>
      <NotificationsPrompt />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {condos.list.length > 1 ? (
            <label className="relative inline-block max-w-full">
              <span className="sr-only">Local</span>
              <select
                value={condos.current.id}
                onChange={(e) => condos.select(e.target.value)}
                className="max-w-full appearance-none truncate rounded-xl bg-transparent py-1 pr-8 text-xl font-bold text-slate-900 outline-none focus-visible:ring-4 focus-visible:ring-sky-100 sm:text-2xl"
              >
                {groupByKind(condos.list.filter((c) => c.id !== UNASSIGNED_ID)).map(({ info, places }) => (
                  <optgroup key={info.kind} label={info.plural}>
                    {places.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {condos.list.some((c) => c.id === UNASSIGNED_ID) && <option value={UNASSIGNED_ID}>Caixas sem local</option>}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-1 size-5 -translate-y-1/2 text-slate-400" />
            </label>
          ) : (
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{condos.current.name}</h1>
          )}
          {condos.current.id === UNASSIGNED_ID && (
            <p className="mt-0.5 text-sm text-slate-500">Visíveis só para administradores. Para liberar a um cliente, vincule a caixa a um condomínio, edifício ou residência.</p>
          )}
          {condos.current.address && (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-slate-500">
              <MapPin className="size-3.5" /> {condos.current.address}
            </p>
          )}
        </div>
      </div>

      <CondominiumDashboard key={condos.current.id} condo={condos.current} />
    </>
  );
}

function CondominiumDashboard({ condo }: { condo: Condominium }) {
  const { isAdmin } = useAuth();
  const devices = usePolling(
    () =>
      condo.id === UNASSIGNED_ID
        ? api.listDevices().then((ds) => ds.filter((d) => !d.condominium_id))
        : api.listDevices(condo.id),
    30_000,
    [condo.id],
  );
  const list = useMemo(() => devices.data ?? [], [devices.data]);

  const AreaIcon = kindInfo(condo.kind).icon;

  const towers = useMemo(() => {
    const groups = new Map<string, DeviceWithReading[]>();
    for (const d of list) {
      const key = d.tower || (condo.id === UNASSIGNED_ID ? 'Caixas' : kindInfo(condo.kind).noArea);
      groups.set(key, [...(groups.get(key) ?? []), d]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [list, condo]);

  const summary = useMemo(() => {
    const withReading = list.filter((d) => d.reading);
    const stored = withReading.reduce((s, d) => s + d.reading!.volume_liters, 0);
    const capacity = withReading.reduce((s, d) => s + d.max_volume_liters, 0);
    return {
      stored,
      capacity,
      percent: capacity ? (stored / capacity) * 100 : null,
      online: list.filter((d) => d.online).length,
      critical: list.filter((d) => d.reading && d.reading.level_percent <= 20).length,
      offline: list.filter((d) => !d.online).length,
    };
  }, [list]);

  if (!devices.data && devices.error) return <ConnectionError message={devices.error.message} onRetry={devices.refresh} />;
  if (!devices.data) return <PageSkeleton />;

  if (list.length === 0) {
    return (
      <EmptyState
        icon={<Droplets className="size-7" />}
        title="Nenhuma caixa neste local"
        text={isAdmin ? 'Cadastre as caixas d\'água e vincule a este local.' : 'As caixas aparecerão aqui assim que os sensores forem instalados.'}
        action={
          isAdmin && (
            <a href={href({ name: 'admin', tab: 'caixas' })} className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700">
              Cadastrar caixa
            </a>
          )
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryTile
          icon={<Droplets className="size-5" />}
          tone="sky"
          label="Água armazenada"
          value={summary.percent != null ? fmtPercent(summary.percent) : '—'}
          detail={summary.capacity ? `${fmtLiters(summary.stored)} de ${fmtLiters(summary.capacity)}` : 'Sem leituras'}
        />
        <SummaryTile
          icon={<Wifi className="size-5" />}
          tone={summary.offline ? 'slate' : 'emerald'}
          label="Sensores online"
          value={`${summary.online} de ${list.length}`}
          detail={summary.offline ? `${summary.offline} sem comunicação` : 'Todos comunicando'}
        />
        <SummaryTile
          icon={<AlertTriangle className="size-5" />}
          tone={summary.critical ? 'rose' : 'emerald'}
          label="Nível crítico (≤ 20%)"
          value={String(summary.critical)}
          detail={summary.critical ? 'Verifique o abastecimento' : 'Nenhuma caixa em alerta'}
        />
      </div>

      {towers.map(([tower, items]) => {
        const stored = items.reduce((s, d) => s + (d.reading?.volume_liters ?? 0), 0);
        const capacity = items.reduce((s, d) => s + d.max_volume_liters, 0);
        return (
          <section key={tower}>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <AreaIcon className="size-4 text-slate-400" /> {tower}
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {fmtLiters(stored)} de {fmtLiters(capacity)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {items.map((d) => (
                <TankMiniCard key={d.device_id} device={d} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const TONES = {
  sky: 'bg-sky-50 text-sky-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  rose: 'bg-rose-50 text-rose-600',
  slate: 'bg-slate-100 text-slate-500',
};

function SummaryTile({ icon, label, value, detail, tone }: { icon: ReactNode; label: string; value: string; detail: string; tone: keyof typeof TONES }) {
  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500">{label}</div>
        <div className="text-xl font-bold tabular-nums text-slate-900">{value}</div>
        <div className="truncate text-xs text-slate-500">{detail}</div>
      </div>
    </div>
  );
}
