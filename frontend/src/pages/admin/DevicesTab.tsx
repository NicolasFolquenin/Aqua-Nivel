import { AlertTriangle, ChevronRight, MapPinOff, Plus, WifiOff, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DeviceFormModal } from '../../components/DeviceFormModal';
import { Button, SelectField } from '../../components/ui';
import { usePolling } from '../../hooks/usePolling';
import { api } from '../../lib/api';
import { fmtLiters, fmtPercent, timeAgo } from '../../lib/format';
import { groupByKind, kindInfo, PLACE_KINDS } from '../../lib/places';
import { shapeName } from '../../lib/shapes';
import type { DeviceWithReading } from '../../lib/types';
import { ConnectionError } from '../states';
import { Toolbar } from './AdminPage';

const NONE = '__none__';
const byName = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });

interface TowerGroup {
  key: string;
  condominiumId: string | null;
  tower: string;
  /** Caixas com a torre/local em branco. */
  noArea: boolean;
  devices: DeviceWithReading[];
}

interface CondoGroup {
  id: string | null;
  name: string;
  icon: LucideIcon;
  /** Posição do tipo (condomínios, edifícios, residências); sem local por último. */
  order: number;
  towers: TowerGroup[];
}

export function DevicesTab() {
  const devices = usePolling(() => api.listDevices(), 60_000, []);
  const condos = usePolling(() => api.listCondominiums(), 0, []);
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<DeviceWithReading | null>(null);
  const [creating, setCreating] = useState<{ condominiumId: string | null; tower: string } | null>(null);

  const groups = useMemo<CondoGroup[]>(() => {
    const places = new Map((condos.data ?? []).map((c) => [c.id, c]));
    const list = (devices.data ?? []).filter((d) =>
      !filter ? true : filter === NONE ? !d.condominium_id : d.condominium_id === filter,
    );

    const byCondo = new Map<string, CondoGroup>();
    for (const d of list) {
      const condoKey = d.condominium_id ?? NONE;
      let condo = byCondo.get(condoKey);
      if (!condo) {
        const place = d.condominium_id ? places.get(d.condominium_id) : undefined;
        const info = kindInfo(place?.kind);
        condo = {
          id: d.condominium_id,
          name: d.condominium_id ? (place?.name ?? '…') : 'Sem local',
          icon: d.condominium_id ? info.icon : MapPinOff,
          order: d.condominium_id ? PLACE_KINDS.indexOf(info) : PLACE_KINDS.length,
          towers: [],
        };
        byCondo.set(condoKey, condo);
      }
      const noArea = !d.tower;
      const tower = d.tower || (d.condominium_id ? kindInfo(places.get(d.condominium_id)?.kind).noArea : 'Caixas');
      let group = condo.towers.find((t) => t.tower === tower);
      if (!group) {
        group = { key: `${condoKey}|${tower}`, condominiumId: d.condominium_id, tower, noArea, devices: [] };
        condo.towers.push(group);
      }
      group.devices.push(d);
    }

    return [...byCondo.values()]
      .sort((a, b) => a.order - b.order || byName(a.name, b.name))
      .map((c) => ({
        ...c,
        towers: c.towers
          .sort((a, b) => byName(a.tower, b.tower))
          .map((t) => ({ ...t, devices: t.devices.sort((a, b) => byName(a.name, b.name)) })),
      }));
  }, [devices.data, condos.data, filter]);

  if (!devices.data && devices.error) return <ConnectionError message={devices.error.message} onRetry={devices.refresh} />;

  const selectedCondo = filter && filter !== NONE ? filter : null;

  return (
    <>
      <Toolbar>
        <SelectField label="Local" value={filter} onChange={(e) => setFilter(e.target.value)} className="w-full sm:w-72">
          <option value="">Todos</option>
          {groupByKind(condos.data ?? []).map(({ info, places }) => (
            <optgroup key={info.kind} label={info.plural}>
              {places.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={NONE}>Sem local</option>
        </SelectField>
        <Button onClick={() => setCreating({ condominiumId: selectedCondo, tower: '' })}>
          <Plus className="size-4" /> Nova caixa
        </Button>
      </Toolbar>

      {!devices.data ? (
        <p className="rounded-2xl border border-slate-200/80 bg-white px-5 py-10 text-center text-sm text-slate-500">Carregando…</p>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl border border-slate-200/80 bg-white px-5 py-10 text-center text-sm text-slate-500">
          Nenhuma caixa cadastrada.
        </p>
      ) : (
        <div className="space-y-6">
          {groups.map((condo) => (
            <section key={condo.id ?? NONE}>
              {/* Com um condomínio filtrado, o título já está no seletor acima. */}
              {!selectedCondo && (
                <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-500">
                  <condo.icon className="size-4" /> {condo.name}
                </h2>
              )}
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                {condo.towers.map((group) => (
                  <TowerRow
                    key={group.key}
                    group={group}
                    onEdit={setEditing}
                    onAdd={() =>
                      setCreating({ condominiumId: group.condominiumId, tower: group.noArea ? '' : group.tower })
                    }
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <DeviceFormModal
        key={creating ? `${creating.condominiumId}|${creating.tower}` : 'closed'}
        open={!!creating}
        onClose={() => setCreating(null)}
        defaultCondominiumId={creating?.condominiumId ?? null}
        defaultTower={creating?.tower}
        onSaved={devices.refresh}
      />
      <DeviceFormModal
        key={editing?.device_id}
        open={!!editing}
        device={editing ?? undefined}
        onClose={() => setEditing(null)}
        onSaved={devices.refresh}
      />
    </>
  );
}

/** Torre recolhida mostra só o resumo; ao abrir, lista as caixas do local. */
function TowerRow({ group, onEdit, onAdd }: { group: TowerGroup; onEdit: (d: DeviceWithReading) => void; onAdd: () => void }) {
  const total = group.devices.length;
  const offline = group.devices.filter((d) => !d.online).length;
  const critical = group.devices.filter((d) => d.reading && d.reading.level_percent <= 20).length;
  const stored = group.devices.reduce((s, d) => s + (d.reading?.volume_liters ?? 0), 0);
  const capacity = group.devices.reduce((s, d) => s + d.max_volume_liters, 0);

  return (
    <details className="group border-b border-slate-100 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 transition select-none hover:bg-slate-50 sm:px-5 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900">{group.tower}</span>
          <span className="block truncate text-xs text-slate-500">
            {total} {total === 1 ? 'caixa' : 'caixas'} · {fmtLiters(stored)} de {fmtLiters(capacity)}
          </span>
        </span>
        {critical > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
            <AlertTriangle className="size-3" /> {critical}
          </span>
        )}
        {offline > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600" title="Sensores sem comunicação">
            <WifiOff className="size-3" /> {offline}
          </span>
        ) : (
          <span className="size-2.5 shrink-0 rounded-full bg-emerald-500" title="Todos os sensores online" />
        )}
      </summary>

      <ul className="divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/60">
        {group.devices.map((d) => (
          <li key={d.device_id}>
            <button
              type="button"
              onClick={() => onEdit(d)}
              className="flex w-full flex-wrap items-center gap-x-4 gap-y-0.5 py-3 pr-4 pl-11 text-left transition hover:bg-white sm:pr-5 sm:pl-12"
            >
              <span className={`size-2.5 shrink-0 rounded-full ${d.online ? 'bg-emerald-500' : 'bg-slate-300'}`} title={d.online ? 'Online' : 'Offline'} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">{d.name}</span>
                <span className="block truncate text-xs text-slate-500">
                  {shapeName(d.shape)} · {fmtLiters(d.max_volume_liters)} · <code className="font-mono text-[11px] text-slate-400">{d.device_id}</code>
                </span>
              </span>
              <span className="text-right">
                <span className="block text-sm font-semibold tabular-nums text-slate-800">{d.reading ? fmtPercent(d.reading.level_percent) : '—'}</span>
                <span className="block text-xs text-slate-500">{d.last_seen_at ? timeAgo(d.last_seen_at) : 'sem leituras'}</span>
                {d.calibration_pending && <span className="block text-xs font-medium text-sky-700">aguardando calibração</span>}
              </span>
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={onAdd}
            className="flex w-full items-center gap-2 py-2.5 pr-4 pl-11 text-left text-sm font-medium text-sky-700 transition hover:bg-white sm:pl-12"
          >
            <Plus className="size-4" /> Adicionar caixa{group.noArea ? '' : ` em ${group.tower}`}
          </button>
        </li>
      </ul>
    </details>
  );
}
