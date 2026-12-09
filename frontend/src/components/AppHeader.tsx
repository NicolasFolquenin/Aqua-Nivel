import { Bell, ChevronDown, Download, Droplets, KeyRound, LayoutGrid, LogOut, Settings } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth, useUser } from '../hooks/useAuth';
import { href, type Route } from '../hooks/useRoute';
import { ChangePasswordModal } from './ChangePasswordModal';
import { NotificationsModal, useCanInstall } from './NotificationsModal';
import { promptInstall } from '../lib/push';

export function AppHeader({ route }: { route: Route }) {
  const user = useUser();
  const { logout, isAdmin } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const installable = useCanInstall();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuOpen]);

  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const navItem = (to: Route, label: string, icon: ReactNode, active: boolean) => (
    <a
      href={href(to)}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
        active ? 'bg-sky-50 text-sky-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </a>
  );

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <a href="#/" className="mr-2 flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-sky-400 to-sky-700 text-white shadow-sm">
            <Droplets className="size-5" />
          </span>
          <span className="text-lg font-bold tracking-tight text-slate-900">AquaNível</span>
        </a>

        {isAdmin && (
          <nav className="flex items-center gap-1">
            {navItem({ name: 'overview' }, 'Painel', <LayoutGrid className="size-4" />, route.name !== 'admin')}
            {navItem({ name: 'admin', tab: 'caixas' }, 'Administração', <Settings className="size-4" />, route.name === 'admin')}
          </nav>
        )}

        <div ref={menuRef} className="relative ml-auto">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-2 rounded-xl py-1.5 pr-2 pl-1.5 transition hover:bg-slate-100"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <span className="grid size-8 place-items-center rounded-full bg-slate-800 text-xs font-semibold text-white">
              {initials || '?'}
            </span>
            <span className="hidden text-left leading-tight md:block">
              <span className="block text-sm font-semibold text-slate-800">{user.name}</span>
              <span className="block text-xs text-slate-500">{user.position || (isAdmin ? 'Administrador' : 'Usuário')}</span>
            </span>
            <ChevronDown className="size-4 text-slate-400" />
          </button>

          {menuOpen && (
            <div role="menu" className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl">
              <div className="border-b border-slate-100 px-4 py-3">
                <div className="truncate text-sm font-semibold text-slate-900">{user.name}</div>
                <div className="truncate text-xs text-slate-500">{user.email}</div>
              </div>
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setNotifOpen(true);
                }}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                <Bell className="size-4" /> Notificações
              </button>
              {installable && (
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void promptInstall();
                  }}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Download className="size-4" /> Instalar app
                </button>
              )}
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setChangingPassword(true);
                }}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                <KeyRound className="size-4" /> Alterar senha
              </button>
              <button
                role="menuitem"
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="size-4" /> Sair
              </button>
            </div>
          )}
        </div>
      </div>

      <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
      <NotificationsModal open={notifOpen} onClose={() => setNotifOpen(false)} />
    </header>
  );
}
