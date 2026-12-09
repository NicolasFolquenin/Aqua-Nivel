import type {
  Condominium,
  CondominiumInput,
  CreateDeviceInput,
  CreateDeviceResponse,
  Device,
  DeviceInput,
  DeviceWithReading,
  HistoryRange,
  HistoryResponse,
  LatestResponse,
  NotifyPrefs,
  User,
  UserInput,
} from './types';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

/** Endereço público da API, usado para montar a configuração do firmware. */
export const apiOrigin = () => BASE_URL || window.location.origin;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Erros por campo devolvidos pelo backend. */
    public readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super(message);
  }
}

/** Disparado quando a sessão expira no meio do uso (qualquer 401 fora do login). */
export const sessionExpired = new EventTarget();

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  try {
    if (USE_MOCK) {
      const { mockRequest } = await import('./mock');
      return await mockRequest<T>(method, path, body);
    }

    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        method,
        credentials: 'include',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(0, 'Sem conexão com o servidor');
    }

    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiError(res.status, data?.error ?? `Erro ${res.status}`, data?.details?.fieldErrors ?? {});
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && !path.startsWith('/api/v1/auth/')) {
      sessionExpired.dispatchEvent(new Event('expired'));
    }
    throw err;
  }
}

const enc = encodeURIComponent;
const qs = (params: Record<string, string | undefined>) => {
  const entries = Object.entries(params).filter((e): e is [string, string] => !!e[1]);
  return entries.length ? `?${new URLSearchParams(entries)}` : '';
};

export const api = {
  // Sessão
  login: (email: string, password: string) =>
    request<{ user: User }>('POST', '/api/v1/auth/login', { email, password }).then((r) => r.user),
  logout: () => request<void>('POST', '/api/v1/auth/logout'),
  me: () => request<{ user: User }>('GET', '/api/v1/auth/me').then((r) => r.user),
  changePassword: (current_password: string, new_password: string) =>
    request<void>('POST', '/api/v1/auth/password', { current_password, new_password }),

  // Condomínios
  listCondominiums: () =>
    request<{ condominiums: Condominium[] }>('GET', '/api/v1/condominiums').then((r) => r.condominiums),
  createCondominium: (input: CondominiumInput) =>
    request<{ condominium: Condominium }>('POST', '/api/v1/condominiums', input).then((r) => r.condominium),
  updateCondominium: (id: string, input: Partial<CondominiumInput>) =>
    request<{ condominium: Condominium }>('PATCH', `/api/v1/condominiums/${enc(id)}`, input).then((r) => r.condominium),
  deleteCondominium: (id: string) => request<void>('DELETE', `/api/v1/condominiums/${enc(id)}`),

  // Caixas
  listDevices: (condominiumId?: string) =>
    request<{ devices: DeviceWithReading[] }>('GET', `/api/v1/devices${qs({ condominium_id: condominiumId })}`).then(
      (r) => r.devices,
    ),
  createDevice: (input: CreateDeviceInput) => request<CreateDeviceResponse>('POST', '/api/v1/devices', input),
  updateDevice: (id: string, input: Partial<DeviceInput>) =>
    request<Device>('PATCH', `/api/v1/devices/${enc(id)}/config`, input),
  deleteDevice: (id: string) => request<void>('DELETE', `/api/v1/devices/${enc(id)}`),
  /** A leitura atual do sensor vira o nível 100% (caixa cheia agora). */
  calibrateFull: (id: string) => request<Device>('POST', `/api/v1/devices/${enc(id)}/calibrate-full`),

  // Notificações (Web Push)
  pushPublicKey: () => request<{ public_key: string }>('GET', '/api/v1/notifications/vapid-public-key').then((r) => r.public_key),
  pushSubscribe: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    request<void>('POST', '/api/v1/notifications/subscriptions', sub),
  pushUnsubscribe: (endpoint: string) => request<void>('DELETE', '/api/v1/notifications/subscriptions', { endpoint }),
  notifyPrefs: () => request<{ preferences: NotifyPrefs }>('GET', '/api/v1/notifications/preferences').then((r) => r.preferences),
  updateNotifyPrefs: (patch: Partial<NotifyPrefs>) =>
    request<{ preferences: NotifyPrefs }>('PATCH', '/api/v1/notifications/preferences', patch).then((r) => r.preferences),
  pushTest: () => request<{ sent: number }>('POST', '/api/v1/notifications/test'),
  rotateKey: (id: string) =>
    request<{ device_id: string; api_key: string }>('POST', `/api/v1/devices/${enc(id)}/rotate-key`),
  latest: (id: string) => request<LatestResponse>('GET', `/api/v1/devices/${enc(id)}/latest`),
  history: (id: string, range: HistoryRange) =>
    request<HistoryResponse>('GET', `/api/v1/devices/${enc(id)}/history?range=${range}`),

  // Usuários (admin)
  listUsers: () => request<{ users: User[] }>('GET', '/api/v1/users').then((r) => r.users),
  createUser: (input: UserInput) => request<{ user: User }>('POST', '/api/v1/users', input).then((r) => r.user),
  updateUser: (id: string, input: Partial<UserInput>) =>
    request<{ user: User }>('PATCH', `/api/v1/users/${enc(id)}`, input).then((r) => r.user),

};
