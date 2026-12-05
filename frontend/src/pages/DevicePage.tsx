import { ArrowLeft, SearchX, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { DeviceFormModal } from '../components/DeviceFormModal';
import { HistoryCard } from '../components/HistoryCard';
import { TankCard } from '../components/TankCard';
import { useAuth } from '../hooks/useAuth';
import { usePolling } from '../hooks/usePolling';
import { href, navigate } from '../hooks/useRoute';
import { api, ApiError } from '../lib/api';
import { shapeName } from '../lib/shapes';
import type { HistoryRange } from '../lib/types';
import { ConnectionError, EmptyState, PageSkeleton } from './states';

const LATEST_INTERVAL = 30_000;
const HISTORY_INTERVAL = 5 * 60_000;

export function DevicePage({ id }: { id: string }) {
  const { isAdmin } = useAuth();
  const [range, setRange] = useState<HistoryRange>('24h');
  const [editing, setEditing] = useState(false);

  const latest = usePolling(() => api.latest(id), LATEST_INTERVAL, [id]);
  const history = usePolling(() => api.history(id, range), HISTORY_INTERVAL, [id, range]);
  const condos = usePolling(() => api.listCondominiums(), 0, []);

  if (!latest.data && latest.error) {
    if (latest.error instanceof ApiError && latest.error.status === 404) {
      return (
        <EmptyState
          icon={<SearchX className="size-7" />}
          title="Caixa não encontrada"
          text="Ela pode ter sido removida ou você não tem acesso a ela."
          action={<a href="#/" className="text-sm font-semibold text-sky-700 hover:underline">Voltar ao painel</a>}
        />
      );
    }
    return <ConnectionError message={latest.error.message} onRetry={latest.refresh} />;
  }
  if (!latest.data) return <PageSkeleton />;

  const device = latest.data.device;
  const condo = condos.data?.find((c) => c.id === device.condominium_id);

  return (
    <>
      <nav className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <a href={href({ name: 'overview' })} className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline">
          <ArrowLeft className="size-4" />
          {condo?.name ?? 'Painel'}
        </a>
        {device.tower && <span className="text-slate-400">/ {device.tower}</span>}
        <span className="ml-auto text-xs text-slate-500">{shapeName(device.shape)}</span>
      </nav>

      {latest.error && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800 ring-1 ring-inset ring-amber-200">
          <WifiOff className="size-4 shrink-0" />
          Sem conexão com o servidor. Exibindo os últimos dados recebidos.
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(320px,380px)_1fr]">
        <TankCard latest={latest.data} onConfigure={isAdmin ? () => setEditing(true) : undefined} />
        <HistoryCard history={history.data} loading={history.loading} range={range} onRangeChange={setRange} />
      </div>

      {isAdmin && (
        <DeviceFormModal
          open={editing}
          device={device}
          onClose={() => setEditing(false)}
          onSaved={() => {
            void latest.refresh();
            void history.refresh();
          }}
          onDeleted={() => navigate({ name: 'overview' })}
        />
      )}
    </>
  );
}
