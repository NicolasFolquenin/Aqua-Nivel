import { RefreshCw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '../components/ui';

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="mx-auto mt-8 max-w-md rounded-3xl border border-slate-200/80 bg-white px-6 py-12 text-center shadow-sm">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-sky-50 text-sky-600">{icon}</span>
      <h1 className="mt-4 text-xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-500">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ConnectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-auto mt-8 max-w-md rounded-3xl border border-slate-200/80 bg-white px-6 py-12 text-center shadow-sm">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-rose-50 text-rose-600">
        <WifiOff className="size-7" />
      </span>
      <h1 className="mt-4 text-xl font-semibold text-slate-900">Não foi possível carregar</h1>
      <p className="mt-2 text-sm text-slate-500">{message}</p>
      <Button variant="secondary" className="mt-6" onClick={onRetry}>
        <RefreshCw className="size-4" /> Tentar novamente
      </Button>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[84px] rounded-2xl bg-white shadow-sm" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-60 rounded-2xl bg-white shadow-sm" />
        ))}
      </div>
    </div>
  );
}
