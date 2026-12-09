import { Bell, BellOff, BellRing, CheckCircle2, Download, Loader2, Share, SquarePlus, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import {
  canInstall,
  currentSubscription,
  disablePush,
  enablePush,
  installChanged,
  promptInstall,
  pushSupport,
} from '../lib/push';
import type { NotifyPrefs } from '../lib/types';
import { Button, ErrorNote, Modal } from './ui';

type DeviceState = 'loading' | 'on' | 'off' | 'blocked';

/** Estado das notificações neste aparelho. */
function usePushState() {
  const support = pushSupport();
  const [state, setState] = useState<DeviceState>('loading');

  const refresh = useCallback(async () => {
    if (support !== 'ok') return setState('off');
    if (Notification.permission === 'denied') return setState('blocked');
    const sub = await currentSubscription().catch(() => null);
    setState(sub && Notification.permission === 'granted' ? 'on' : 'off');
  }, [support]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { support, state, refresh };
}

export function useCanInstall() {
  const [can, setCan] = useState(canInstall);
  useEffect(() => {
    const update = () => setCan(canInstall());
    installChanged.addEventListener('change', update);
    return () => installChanged.removeEventListener('change', update);
  }, []);
  return can;
}

export function NotificationsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Notificações">
      <NotificationsSettings />
    </Modal>
  );
}

const PREF_ITEMS: { key: keyof NotifyPrefs; title: string; text: string }[] = [
  { key: 'critical', title: 'Nível crítico', text: 'Caixa com 20% ou menos, e quando volta a encher.' },
  { key: 'low', title: 'Nível baixo', text: 'Caixa com 40% ou menos.' },
  { key: 'offline', title: 'Sensor sem comunicação', text: 'Sensor parou de enviar leituras, e quando volta.' },
];

function NotificationsSettings() {
  const { support, state, refresh } = usePushState();
  const installable = useCanInstall();
  const [prefs, setPrefs] = useState<NotifyPrefs | null>(null);
  const [busy, setBusy] = useState<'enable' | 'disable' | 'test' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testSent, setTestSent] = useState(false);

  useEffect(() => {
    api.notifyPrefs().then(setPrefs).catch(() => setError('Não foi possível carregar suas preferências.'));
  }, []);

  const run = async (kind: 'enable' | 'disable' | 'test', fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    setTestSent(false);
    try {
      await fn();
      if (kind === 'test') setTestSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo deu errado. Tente de novo.');
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  const togglePref = async (key: keyof NotifyPrefs) => {
    if (!prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      setPrefs(await api.updateNotifyPrefs({ [key]: next[key] }));
    } catch {
      setPrefs(prefs);
      setError('Não foi possível salvar. Tente de novo.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Este aparelho */}
      <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
        {support === 'ios-install' ? (
          <IosInstallSteps />
        ) : support === 'unsupported' ? (
          <p className="flex gap-2 text-sm text-slate-600">
            <BellOff className="mt-0.5 size-4 shrink-0 text-slate-400" />
            Este navegador não recebe notificações. No celular, use o Chrome (Android) ou instale o app pelo Safari (iPhone).
          </p>
        ) : state === 'loading' ? (
          <Loader2 className="mx-auto size-5 animate-spin text-slate-400" />
        ) : state === 'blocked' ? (
          <p className="flex gap-2 text-sm text-amber-800">
            <BellOff className="mt-0.5 size-4 shrink-0" />
            As notificações estão bloqueadas para o AquaNível neste aparelho. Libere nas configurações do navegador (ícone de cadeado ao lado do
            endereço) ou do celular e volte aqui.
          </p>
        ) : state === 'on' ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
              <BellRing className="size-4" /> Ativadas neste aparelho
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!!busy} onClick={() => run('test', api.pushTest)}>
                {busy === 'test' ? <Loader2 className="size-4 animate-spin" /> : <Bell className="size-4" />} Enviar teste
              </Button>
              <Button variant="danger" disabled={!!busy} onClick={() => run('disable', disablePush)}>
                {busy === 'disable' ? <Loader2 className="size-4 animate-spin" /> : <BellOff className="size-4" />} Desativar aqui
              </Button>
            </div>
            {testSent && (
              <p className="flex items-center gap-1.5 text-xs text-slate-600">
                <CheckCircle2 className="size-3.5 text-emerald-500" /> Enviada. Deve chegar em alguns segundos.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Receba um aviso neste aparelho quando uma caixa estiver baixa ou um sensor parar, mesmo com o app fechado.
            </p>
            <Button disabled={!!busy} onClick={() => run('enable', enablePush)} className="w-full">
              {busy === 'enable' ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />} Ativar notificações neste aparelho
            </Button>
          </div>
        )}
      </section>

      {error && <ErrorNote>{error}</ErrorNote>}

      {/* Preferências da conta (valem para todos os aparelhos) */}
      <section>
        <h3 className="mb-1 text-sm font-semibold text-slate-900">O que avisar</h3>
        <p className="mb-3 text-xs text-slate-500">Vale para todos os aparelhos em que você ativar.</p>
        <div className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-200">
          {PREF_ITEMS.map((item) => (
            <label key={item.key} className="flex cursor-pointer items-center gap-3 px-4 py-3">
              <span className="flex-1">
                <span className="block text-sm font-medium text-slate-800">{item.title}</span>
                <span className="block text-xs text-slate-500">{item.text}</span>
              </span>
              <Switch checked={prefs?.[item.key] ?? false} disabled={!prefs} onChange={() => void togglePref(item.key)} />
            </label>
          ))}
        </div>
      </section>

      {installable && (
        <Button variant="secondary" className="w-full" onClick={() => void promptInstall()}>
          <Download className="size-4" /> Instalar o app AquaNível
        </Button>
      )}
    </div>
  );
}

function Switch({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <span className="relative inline-flex shrink-0">
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={onChange} />
      <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-sky-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-600 peer-disabled:opacity-50" />
      <span className="absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
    </span>
  );
}

function IosInstallSteps() {
  return (
    <div className="space-y-2 text-sm text-slate-700">
      <p className="font-semibold text-slate-900">No iPhone, instale o app primeiro:</p>
      <ol className="space-y-1.5">
        <li className="flex items-center gap-2">
          <span className="grid size-5 place-items-center rounded-full bg-sky-600 text-xs font-bold text-white">1</span>
          No Safari, toque em <Share className="size-4 text-sky-600" /> <b>Compartilhar</b>
        </li>
        <li className="flex items-center gap-2">
          <span className="grid size-5 place-items-center rounded-full bg-sky-600 text-xs font-bold text-white">2</span>
          Escolha <SquarePlus className="size-4 text-sky-600" /> <b>Adicionar à Tela de Início</b>
        </li>
        <li className="flex items-center gap-2">
          <span className="grid size-5 place-items-center rounded-full bg-sky-600 text-xs font-bold text-white">3</span>
          Abra o AquaNível pelo ícone e ative aqui
        </li>
      </ol>
      <p className="text-xs text-slate-500">Requer iOS 16.4 ou mais novo.</p>
    </div>
  );
}

const PROMPT_KEY = 'aquanivel:notif-prompt-dismissed';

/** Faixa no painel convidando a ativar as notificações (some quando ativadas ou dispensada). */
export function NotificationsPrompt() {
  const { support, state, refresh } = usePushState();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(PROMPT_KEY) === '1');
  const [open, setOpen] = useState(false);

  if (dismissed || support === 'unsupported' || state === 'loading' || state === 'on') return null;

  return (
    <>
      <div className="mb-6 flex items-center gap-3 rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-100">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-600 text-white">
          <BellRing className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Seja avisado antes de faltar água</p>
          <p className="text-xs text-slate-600">
            {support === 'ios-install' ? 'Instale o app na tela de início para receber notificações.' : 'Ative as notificações neste aparelho.'}
          </p>
        </div>
        <Button className="shrink-0" onClick={() => setOpen(true)}>
          {support === 'ios-install' ? 'Como instalar' : 'Ativar'}
        </Button>
        <button
          type="button"
          aria-label="Dispensar"
          onClick={() => {
            localStorage.setItem(PROMPT_KEY, '1');
            setDismissed(true);
          }}
          className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600"
        >
          <X className="size-4" />
        </button>
      </div>
      <NotificationsModal
        open={open}
        onClose={() => {
          setOpen(false);
          void refresh();
        }}
      />
    </>
  );
}
