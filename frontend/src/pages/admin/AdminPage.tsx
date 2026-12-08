import { Droplets, ShieldAlert, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { href, type AdminTab } from '../../hooks/useRoute';
import { EmptyState } from '../states';
import { PLACE_KINDS, kindByTab } from '../../lib/places';
import { DevicesTab } from './DevicesTab';
import { PlacesTab } from './PlacesTab';
import { UsersTab } from './UsersTab';

const TABS: { id: AdminTab; label: string; icon: ReactNode }[] = [
  { id: 'caixas', label: 'Caixas', icon: <Droplets className="size-4" /> },
  ...PLACE_KINDS.map(({ tab, plural, icon: Icon }) => ({ id: tab, label: plural, icon: <Icon className="size-4" /> })),
  { id: 'usuarios', label: 'Usuários', icon: <Users className="size-4" /> },
];

export function AdminPage({ tab }: { tab: AdminTab }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return <EmptyState icon={<ShieldAlert className="size-7" />} title="Acesso restrito" text="Esta área é só para administradores." />;
  }

  return (
    <>
      <h1 className="mb-4 text-xl font-bold text-slate-900 sm:text-2xl">Administração</h1>
      <nav className="-mx-4 mb-5 flex gap-1 overflow-x-auto px-4 pb-1" aria-label="Seções">
        {TABS.map((t) => (
          <a
            key={t.id}
            href={href({ name: 'admin', tab: t.id })}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              tab === t.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50'
            }`}
          >
            {t.icon}
            {t.label}
          </a>
        ))}
      </nav>

      {tab === 'caixas' && <DevicesTab />}
      {kindByTab(tab) && <PlacesTab key={tab} info={kindByTab(tab)!} />}
      {tab === 'usuarios' && <UsersTab />}
    </>
  );
}

/** Lista em cartão usada pelas abas de administração. */
export function AdminList({ children, empty }: { children: ReactNode; empty?: string | false }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      {empty ? <p className="px-5 py-10 text-center text-sm text-slate-500">{empty}</p> : <ul className="divide-y divide-slate-100">{children}</ul>}
    </div>
  );
}

export function AdminRow({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3.5 text-left transition hover:bg-slate-50 sm:px-5">
        {children}
      </button>
    </li>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-end justify-between gap-3">{children}</div>;
}
