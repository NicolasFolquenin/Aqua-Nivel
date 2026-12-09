/**
 * API simulada no navegador (`npm run dev:mock`), para desenvolver a interface sem
 * backend. Só é carregada quando VITE_USE_MOCK=true. Os dados ficam em memória
 * (somem ao recarregar), exceto a sessão.
 *
 * Logins de teste: admin@demo.local / admin123 · sindico@demo.local / demo12345
 *                  manutencao@demo.local / demo12345
 * Para testar o mostrador: localStorage.setItem('mock-level', '15').
 */
import { ApiError } from './api';
import type {
  NotifyPrefs,
  Condominium,
  CreateDeviceInput,
  Device,
  DeviceInput,
  HistoryPoint,
  HistoryRange,
  Reading,
  User,
  UserInput,
} from './types';

const HOUR = 3_600_000;
const now = () => Date.now();
const iso = (t: number) => new Date(t).toISOString();
const round1 = (n: number) => Math.round(n * 10) / 10;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 43);

// ---------------- dados ----------------

const C1 = 'c00000000000000000000001';
const C2 = 'c00000000000000000000002';
const C3 = 'c00000000000000000000003';

const condos: Condominium[] = [
  { id: C1, kind: 'condominio', name: 'Residencial Jardim das Águas', address: 'Av. das Palmeiras, 1200', created_at: iso(now() - 90 * 24 * HOUR) },
  { id: C2, kind: 'edificio', name: 'Edifício Mirante', address: 'Rua do Mirante, 45', created_at: iso(now() - 40 * 24 * HOUR) },
  { id: C3, kind: 'residencia', name: 'Casa da família Souza', address: 'Rua das Acácias, 310', created_at: iso(now() - 10 * 24 * HOUR) },
];

type MockUser = User & { password: string };
const users: MockUser[] = [
  { id: 'u1', email: 'admin@demo.local', password: 'admin123', name: 'Instalador', role: 'admin', position: 'Instalador', condominium_ids: [], active: true, last_login_at: null, created_at: iso(now()) },
  { id: 'u2', email: 'sindico@demo.local', password: 'demo12345', name: 'Carla Mendes', role: 'member', position: 'Síndico', condominium_ids: [C1], active: true, last_login_at: null, created_at: iso(now()) },
  { id: 'u3', email: 'manutencao@demo.local', password: 'demo12345', name: 'João Pereira', role: 'member', position: 'Manutenção', condominium_ids: [C1, C2], active: true, last_login_at: null, created_at: iso(now()) },
];

type MockDevice = Omit<Device, 'usable_height_cm' | 'online' | 'status'> & {
  phase: number;
  drain: number;
  /** Distância física do sensor até a água cheia (o que o sensor "vê"); padrão: top_margin_cm. */
  sim_full_cm?: number;
  /** Caixa recém-cadastrada: momento em que o "ESP32" manda a primeira leitura. */
  first_reading_at?: number;
};

const baseDevice = (over: Partial<MockDevice> & Pick<MockDevice, 'device_id' | 'name' | 'tower' | 'condominium_id'>): MockDevice => ({
  shape: 'tanque_cilindrico',
  total_height_cm: 205,
  top_margin_cm: 30,
  max_volume_liters: 10000,
  calibration_pending: false,
  calibrated_at: null,
  last_seen_at: iso(now() - 40_000),
  created_at: iso(now() - 30 * 24 * HOUR),
  updated_at: iso(now() - 30 * 24 * HOUR),
  phase: 0,
  drain: 1,
  ...over,
});

const devices: MockDevice[] = [
  baseDevice({ device_id: 'jda-a-sup1', name: 'Superior 1', tower: 'Torre A', condominium_id: C1, phase: 0, drain: 1 }),
  baseDevice({ device_id: 'jda-a-sup2', name: 'Superior 2', tower: 'Torre A', condominium_id: C1, phase: 2, drain: 1.15 }),
  baseDevice({ device_id: 'jda-b-sup1', name: 'Superior 1', tower: 'Torre B', condominium_id: C1, phase: 5, drain: 1.6 }),
  baseDevice({ device_id: 'jda-b-sup2', name: 'Superior 2', tower: 'Torre B', condominium_id: C1, phase: 1, drain: 0.8, last_seen_at: iso(now() - 3 * HOUR) }),
  baseDevice({ device_id: 'jda-c-sup1', name: 'Superior', tower: 'Torre C', condominium_id: C1, phase: 3, drain: 1.25, max_volume_liters: 15000, total_height_cm: 232 }),
  baseDevice({ device_id: 'jda-cisterna', name: 'Cisterna', tower: 'Área comum', condominium_id: C1, phase: 4, drain: 0.5, shape: 'retangular', max_volume_liters: 30000, total_height_cm: 260 }),
  baseDevice({ device_id: 'mir-sup', name: 'Superior', tower: 'Cobertura', condominium_id: C2, phase: 6, drain: 0.9 }),
  baseDevice({ device_id: 'mir-inf', name: 'Inferior', tower: 'Subsolo', condominium_id: C2, phase: 2, drain: 0.6, shape: 'caixa_tradicional', max_volume_liters: 5000, total_height_cm: 165 }),
  baseDevice({ device_id: 'souza-caixa', name: 'Caixa principal', tower: '', condominium_id: C3, phase: 1.5, drain: 0.7, shape: 'caixa_tradicional', max_volume_liters: 1000, total_height_cm: 95, top_margin_cm: 22 }),
];

// ---------------- simulação de nível ----------------

/** Nível simulado: a caixa esvazia durante o dia e reabastece à noite. */
function levelAt(t: number, d: MockDevice): number {
  const date = new Date(t);
  const h = (date.getHours() + date.getMinutes() / 60 + d.phase) % 24;
  const dayFactor = (0.85 + 0.25 * Math.sin(Math.floor(t / (24 * HOUR)) + d.phase)) * d.drain;
  const drop = Math.min(85, 62 * dayFactor);
  let level: number;
  if (h >= 6 && h < 19) level = 98 - ((h - 6) / 13) * drop;
  else if (h >= 19 && h < 21) level = 98 - drop + ((h - 19) / 2) * drop;
  else level = 98;
  return Math.min(100, Math.max(0, level + Math.sin(t / 900_000 + d.phase) * 1.2));
}

function toPublic(d: MockDevice): Device {
  const { phase: _p, drain: _d, sim_full_cm: _s, first_reading_at: _f, ...rest } = d;
  const online = !!d.last_seen_at && now() - Date.parse(d.last_seen_at) < 10 * 60_000;
  return { ...rest, usable_height_cm: d.total_height_cm - d.top_margin_cm, online, status: online ? 'online' : 'offline' };
}

function readingFor(d: MockDevice): Reading | null {
  if (!d.last_seen_at) return null;
  const forced = Number(localStorage.getItem('mock-level') ?? NaN);
  const t = Date.parse(d.last_seen_at);
  const physical = Number.isFinite(forced) ? forced : levelAt(t, d);
  // O sensor mede a distância física; o nível sai da calibração atual (como no backend).
  const fullCm = d.sim_full_cm ?? d.top_margin_cm;
  const distance = round1(d.total_height_cm - (physical / 100) * (d.total_height_cm - fullCm));
  const usable = d.total_height_cm - d.top_margin_cm;
  const water = Math.min(Math.max(d.total_height_cm - distance, 0), Math.max(usable, 0));
  const level = usable > 0 ? (water / usable) * 100 : 0;
  const rssi = -55 - Math.round(((d.phase * 7) % 25) + Math.random() * 4);
  return {
    timestamp: d.last_seen_at,
    distance_cm: distance,
    water_height_cm: round1(water),
    level_percent: round1(level),
    volume_liters: round1((level / 100) * d.max_volume_liters),
    rssi,
    signal: rssi >= -55 ? { quality: 'excelente', bars: 4 } : rssi >= -67 ? { quality: 'bom', bars: 3 } : rssi >= -75 ? { quality: 'regular', bars: 2 } : { quality: 'fraco', bars: 1 },
    uptime_s: 86_400 * 3 + 1234,
  };
}

/** As caixas online "mandam" leitura a cada consulta. */
function touch(d: MockDevice) {
  if (!d.last_seen_at && d.first_reading_at && now() >= d.first_reading_at) {
    d.last_seen_at = iso(now());
    // Mesma regra do backend: a primeira leitura coerente vira o nível 100%.
    const dist = readingFor(d)!.distance_cm;
    if (d.calibration_pending && dist > 0 && dist < d.total_height_cm) {
      Object.assign(d, { top_margin_cm: dist, calibration_pending: false, calibrated_at: iso(now()) });
    }
    return;
  }
  if (d.last_seen_at && now() - Date.parse(d.last_seen_at) < 10 * 60_000) d.last_seen_at = iso(now() - 20_000 - Math.random() * 30_000);
}

// ---------------- sessão e permissões ----------------

const SESSION_KEY = 'mock-session';
const publicUser = ({ password: _pw, ...u }: MockUser): User => u;

function currentUser(): MockUser {
  const id = localStorage.getItem(SESSION_KEY);
  const user = users.find((u) => u.id === id && u.active);
  if (!user) throw new ApiError(401, 'Faça login para continuar');
  return user;
}
function requireAdmin(): MockUser {
  const u = currentUser();
  if (u.role !== 'admin') throw new ApiError(403, 'Apenas administradores');
  return u;
}
const canSee = (u: MockUser, condoId: string | null) => u.role === 'admin' || (!!condoId && u.condominium_ids.includes(condoId));

function findDevice(id: string, u: MockUser): MockDevice {
  const d = devices.find((x) => x.device_id === id);
  if (!d || !canSee(u, d.condominium_id)) throw new ApiError(404, `Dispositivo "${id}" não encontrado`);
  return d;
}

// ---------------- roteamento ----------------

const MOCK_VAPID_KEY = 'BLtnfkJp9u2xg4x5DWzxhT7MUEElNFGVh1Gdy-gp4HwVm5pg-eUA63BXVvWUjCY2IpUBIxMP7iSQstQroCpDTjE';
const DEFAULT_PREFS: NotifyPrefs = { critical: true, low: false, offline: true };
const mockPrefs = new Map<string, NotifyPrefs>();

export async function mockRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  await sleep(150 + Math.random() * 200);
  const url = new URL(path, 'http://mock');
  const p = url.pathname.replace(/^\/api\/v1/, '');
  const b = (body ?? {}) as Record<string, unknown>;
  const r = <R>(v: R) => v as unknown as T;

  // --- auth ---
  if (p === '/auth/login' && method === 'POST') {
    const u = users.find((x) => x.email === String(b.email).toLowerCase().trim() && x.password === b.password && x.active);
    if (!u) throw new ApiError(401, 'E-mail ou senha incorretos');
    u.last_login_at = iso(now());
    localStorage.setItem(SESSION_KEY, u.id);
    return r({ user: publicUser(u) });
  }
  if (p === '/auth/logout') {
    localStorage.removeItem(SESSION_KEY);
    return r(undefined);
  }
  if (p === '/auth/me') return r({ user: publicUser(currentUser()) });

  // --- notificações (no mock não há servidor de push: o "teste" é exibido localmente) ---
  if (p.startsWith('/notifications/')) {
    const u = currentUser();
    if (p === '/notifications/vapid-public-key') return r({ public_key: MOCK_VAPID_KEY });
    if (p === '/notifications/subscriptions') return r(undefined);
    if (p === '/notifications/preferences') {
      if (method === 'PATCH') mockPrefs.set(u.id, { ...(mockPrefs.get(u.id) ?? DEFAULT_PREFS), ...(b as Partial<NotifyPrefs>) });
      return r({ preferences: mockPrefs.get(u.id) ?? DEFAULT_PREFS });
    }
    if (p === '/notifications/test') {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (!reg || Notification.permission !== 'granted') throw new ApiError(409, 'Nenhum aparelho ativo para receber. Ative as notificações neste aparelho e tente de novo.');
      await reg.showNotification('AquaNível', {
        body: 'Notificações ativadas! Você vai ser avisado quando uma caixa precisar de atenção.',
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        data: { url: '/#/' },
      });
      return r({ sent: 1 });
    }
  }
  if (p === '/auth/password') {
    const u = currentUser();
    if (b.current_password !== u.password) throw new ApiError(400, 'Senha atual incorreta', { current_password: ['Senha atual incorreta'] });
    u.password = String(b.new_password);
    return r(undefined);
  }

  // --- condomínios ---
  if (p === '/condominiums') {
    if (method === 'GET') {
      const u = currentUser();
      return r({
        condominiums: condos
          .filter((c) => canSee(u, c.id))
          .sort((a, c) => a.name.localeCompare(c.name))
          .map((c) => ({ ...c, device_count: devices.filter((d) => d.condominium_id === c.id).length })),
      });
    }
    requireAdmin();
    const c: Condominium = { id: newId(), kind: (b.kind as Condominium['kind']) ?? 'condominio', name: String(b.name), address: String(b.address ?? ''), created_at: iso(now()) };
    condos.push(c);
    return r({ condominium: { ...c, device_count: 0 } });
  }
  let m = p.match(/^\/condominiums\/([^/]+)$/);
  if (m) {
    requireAdmin();
    const c = condos.find((x) => x.id === m![1]);
    if (!c) throw new ApiError(404, 'Condomínio não encontrado');
    if (method === 'DELETE') {
      if (devices.some((d) => d.condominium_id === c.id)) throw new ApiError(409, 'Mova ou exclua as caixas deste condomínio antes');
      condos.splice(condos.indexOf(c), 1);
      users.forEach((u) => (u.condominium_ids = u.condominium_ids.filter((id) => id !== c.id)));
      return r(undefined);
    }
    Object.assign(c, b);
    return r({ condominium: c });
  }

  // --- usuários ---
  if (p === '/users') {
    requireAdmin();
    if (method === 'GET') return r({ users: users.map(publicUser).sort((a, c) => a.name.localeCompare(c.name)) });
    const input = b as unknown as UserInput;
    if (users.some((u) => u.email === input.email?.toLowerCase())) throw new ApiError(409, 'Já existe um usuário com este e-mail', { email: ['E-mail já cadastrado'] });
    const u: MockUser = { id: newId(), email: input.email!.toLowerCase(), password: input.password!, name: input.name, role: input.role, position: input.position, condominium_ids: input.condominium_ids, active: true, last_login_at: null, created_at: iso(now()) };
    users.push(u);
    return r({ user: publicUser(u) });
  }
  m = p.match(/^\/users\/([^/]+)$/);
  if (m) {
    requireAdmin();
    const u = users.find((x) => x.id === m![1]);
    if (!u) throw new ApiError(404, 'Usuário não encontrado');
    const input = b as Partial<UserInput>;
    const losesAdmin = u.role === 'admin' && (input.role === 'member' || input.active === false);
    if (losesAdmin && users.filter((x) => x.role === 'admin' && x.active).length <= 1) throw new ApiError(400, 'Este é o último administrador ativo');
    Object.assign(u, input);
    return r({ user: publicUser(u) });
  }

  // --- caixas ---
  if (p === '/devices') {
    const u = currentUser();
    if (method === 'GET') {
      const condoId = url.searchParams.get('condominium_id');
      const list = devices
        .filter((d) => canSee(u, d.condominium_id) && (!condoId || d.condominium_id === condoId))
        .sort((a, c) => (a.tower + a.name).localeCompare(c.tower + c.name, 'pt-BR', { numeric: true }));
      list.forEach(touch);
      return r({ devices: list.map((d) => ({ ...toPublic(d), reading: readingFor(d) })) });
    }
    requireAdmin();
    const { calibrate_on_first_reading, ...input } = b as unknown as CreateDeviceInput;
    if (devices.some((d) => d.device_id === input.device_id)) throw new ApiError(409, 'Identificador já usado', { device_id: ['Identificador já usado'] });
    // Simula um ESP32 instalado com a caixa cheia que manda a primeira leitura ~8 s depois.
    const d = baseDevice({
      ...input,
      calibration_pending: calibrate_on_first_reading ?? true,
      last_seen_at: null,
      created_at: iso(now()),
      updated_at: iso(now()),
      phase: Math.random() * 8,
      drain: 0,
      sim_full_cm: round1(24 + Math.random() * 8),
      first_reading_at: now() + 8_000,
    });
    devices.push(d);
    return r({ device: toPublic(d), api_key: randomKey() });
  }

  m = p.match(/^\/devices\/([^/]+)(?:\/(latest|history|config|rotate-key|calibrate-full))?$/);
  if (m) {
    const u = currentUser();
    const d = findDevice(decodeURIComponent(m[1]!), u);
    switch (m[2]) {
      case 'latest':
        touch(d);
        return r({ device: toPublic(d), online: toPublic(d).online, status: toPublic(d).status, reading: readingFor(d) });
      case 'history': {
        const range = (url.searchParams.get('range') ?? '24h') as HistoryRange;
        return r(history(d, range));
      }
      case 'config': {
        requireAdmin();
        d.sim_full_cm ??= d.top_margin_cm;
        Object.assign(d, b as Partial<DeviceInput>, { updated_at: iso(now()) });
        return r(toPublic(d));
      }
      case 'calibrate-full': {
        requireAdmin();
        const reading = readingFor(d);
        if (!reading || !toPublic(d).online) throw new ApiError(409, 'Sem leitura recente do sensor. Ligue o ESP32 e aguarde a próxima leitura.');
        if (reading.distance_cm >= d.total_height_cm) throw new ApiError(409, `O sensor mediu ${reading.distance_cm} cm, que não é menor que a distância até o fundo (${d.total_height_cm} cm).`);
        Object.assign(d, { sim_full_cm: d.sim_full_cm ?? d.top_margin_cm, top_margin_cm: reading.distance_cm, calibration_pending: false, calibrated_at: iso(now()), updated_at: iso(now()) });
        return r(toPublic(d));
      }
      case 'rotate-key':
        requireAdmin();
        return r({ device_id: d.device_id, api_key: randomKey() });
      default:
        if (method === 'DELETE') {
          requireAdmin();
          devices.splice(devices.indexOf(d), 1);
          return r(undefined);
        }
        return r(toPublic(d));
    }
  }

  throw new ApiError(404, `Rota não encontrada: ${method} ${p}`);
}

function history(d: MockDevice, range: HistoryRange) {
  const hours = range === '7d' ? 168 : 24;
  const last = Math.floor(now() / HOUR) * HOUR;
  const seen = d.last_seen_at ? Date.parse(d.last_seen_at) : 0;
  const points: HistoryPoint[] = [];
  for (let t = last - hours * HOUR; t <= last; t += HOUR) {
    // Lacunas: antes do cadastro, depois de ficar offline, e uma queda de Wi-Fi há ~2 dias.
    const gap = !d.last_seen_at || t > seen || (now() - t > 50 * HOUR && now() - t < 54 * HOUR) || t < Date.parse(d.created_at);
    if (gap) {
      points.push({ timestamp: iso(t), level_percent: null, volume_liters: null, min_level_percent: null, max_level_percent: null, avg_rssi: null, samples: 0 });
      continue;
    }
    const level = levelAt(t + HOUR / 2, d);
    points.push({
      timestamp: iso(t),
      level_percent: round1(level),
      volume_liters: round1((level / 100) * d.max_volume_liters),
      min_level_percent: round1(Math.min(levelAt(t, d), levelAt(t + HOUR, d))),
      max_level_percent: round1(Math.max(levelAt(t, d), levelAt(t + HOUR, d))),
      avg_rssi: -62,
      samples: 12,
    });
  }
  return { device_id: d.device_id, range, bucket: 'hour', from: iso(now() - hours * HOUR), to: iso(now()), max_volume_liters: d.max_volume_liters, points };
}
