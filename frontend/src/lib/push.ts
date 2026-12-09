import { api } from './api';

/*
 * App instalável (PWA) e notificações Web Push.
 * - Android/Chrome/Edge: funciona no navegador ou com o app instalado.
 * - iPhone/iPad: só com o app instalado na tela de início (iOS 16.4 ou mais novo).
 */

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Aberto como app instalado (sem barra do navegador). */
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export type PushSupport = 'ok' | 'ios-install' | 'unsupported';

export function pushSupport(): PushSupport {
  const hasApis = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (isIos() && !isStandalone()) return 'ios-install';
  return hasApis && window.isSecureContext ? 'ok' : 'unsupported';
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registra o service worker uma vez (chamado ao abrir o app). */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!registration) {
    registration =
      'serviceWorker' in navigator && window.isSecureContext
        ? navigator.serviceWorker.register('/sw.js').catch((err) => {
            console.warn('[pwa] service worker não registrado:', err);
            return null;
          })
        : Promise.resolve(null);
  }
  return registration;
}

async function readyRegistration() {
  const reg = await registerServiceWorker();
  if (!reg) throw new Error('Este navegador não suporta notificações.');
  return navigator.serviceWorker.ready;
}

function base64UrlToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Inscrição deste aparelho, se existir. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'ok') return null;
  const reg = await registerServiceWorker();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Pede permissão, inscreve este aparelho e avisa o servidor. */
export async function enablePush(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'As notificações estão bloqueadas para este site. Libere nas configurações do navegador ou do celular e tente de novo.'
        : 'Permissão não concedida.',
    );
  }
  const reg = await readyRegistration();
  const key = await api.pushPublicKey();
  let sub = await reg.pushManager.getSubscription();
  // Chave do servidor mudou (ex.: banco recriado): a inscrição antiga não serve mais.
  const current = sub?.options.applicationServerKey;
  if (sub && current && btoa(String.fromCharCode(...new Uint8Array(current))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(key) });
  const json = sub.toJSON();
  await api.pushSubscribe({ endpoint: sub.endpoint, keys: { p256dh: json.keys!.p256dh!, auth: json.keys!.auth! } });
}

/** Desliga as notificações neste aparelho (também usado ao sair da conta). */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return;
  await api.pushUnsubscribe(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/** Aparelho já inscrito: reenvia ao servidor (caso a inscrição tenha sido renovada ou trocado o usuário). */
export async function syncPush(): Promise<void> {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  const sub = await currentSubscription();
  if (!sub) return;
  const json = sub.toJSON();
  await api.pushSubscribe({ endpoint: sub.endpoint, keys: { p256dh: json.keys!.p256dh!, auth: json.keys!.auth! } }).catch(() => undefined);
}

// --- Instalação (Android/Chrome/Edge oferecem um botão; no iPhone é pelo menu Compartilhar) ---

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let installEvent: BeforeInstallPromptEvent | null = null;
export const installChanged = new EventTarget();

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e as BeforeInstallPromptEvent;
  installChanged.dispatchEvent(new Event('change'));
});
window.addEventListener('appinstalled', () => {
  installEvent = null;
  installChanged.dispatchEvent(new Event('change'));
});

export const canInstall = () => installEvent !== null;

export async function promptInstall(): Promise<boolean> {
  if (!installEvent) return false;
  await installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null;
  installChanged.dispatchEvent(new Event('change'));
  return outcome === 'accepted';
}
