import type { ShapeId } from './shapes';

// Espelha as respostas da API (backend/src/modules/*).

export type DeviceStatus = 'online' | 'offline';
export type SignalQuality = 'excelente' | 'bom' | 'regular' | 'fraco';
export type HistoryRange = '24h' | '7d';
export type Role = 'admin' | 'member';

export interface User {
  id: string;
  email: string;
  name: string;
  /** admin: instalador (vê e edita tudo). member: síndico, manutenção etc. (só leitura). */
  role: Role;
  position: string;
  condominium_ids: string[];
  active: boolean;
  last_login_at: string | null;
  created_at: string;
}

/** Tipo de local: condomínio (várias torres), edifício (um prédio) ou residência (casa). */
export type PlaceKind = 'condominio' | 'edificio' | 'residencia';

/** Local onde ficam as caixas (condomínio, edifício ou residência). */
export interface Condominium {
  id: string;
  kind: PlaceKind;
  name: string;
  address: string;
  created_at: string;
  device_count?: number;
}

export interface Device {
  device_id: string;
  name: string;
  condominium_id: string | null;
  tower: string;
  /** Formato aproximado: define como o volume cresce com a altura. */
  shape: ShapeId;
  total_height_cm: number;
  top_margin_cm: number;
  usable_height_cm: number;
  max_volume_liters: number;
  /** A próxima leitura do sensor vai definir o nível 100% (instalação com a caixa cheia). */
  calibration_pending: boolean;
  /** Quando o nível 100% foi definido por uma leitura do sensor. */
  calibrated_at: string | null;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
  online: boolean;
  status: DeviceStatus;
}

export interface Reading {
  timestamp: string;
  distance_cm: number;
  water_height_cm: number;
  level_percent: number;
  volume_liters: number;
  rssi: number;
  signal: { quality: SignalQuality; bars: 1 | 2 | 3 | 4 };
  uptime_s: number;
}

export interface DeviceWithReading extends Device {
  reading: Reading | null;
}

export interface LatestResponse {
  device: Device;
  online: boolean;
  status: DeviceStatus;
  reading: Reading | null;
}

export interface HistoryPoint {
  timestamp: string;
  level_percent: number | null;
  volume_liters: number | null;
  min_level_percent: number | null;
  max_level_percent: number | null;
  avg_rssi: number | null;
  samples: number;
}

export interface HistoryResponse {
  device_id: string;
  range: HistoryRange;
  bucket: 'hour';
  from: string;
  to: string;
  max_volume_liters: number;
  points: HistoryPoint[];
}

export interface DeviceInput {
  name: string;
  condominium_id: string | null;
  tower: string;
  shape: ShapeId;
  total_height_cm: number;
  top_margin_cm: number;
  max_volume_liters: number;
  calibration_pending?: boolean;
}

export interface CreateDeviceInput extends Omit<DeviceInput, 'calibration_pending'> {
  device_id: string;
  /** A primeira leitura do sensor define o nível 100% (padrão no servidor: true). */
  calibrate_on_first_reading?: boolean;
}

export interface CreateDeviceResponse {
  device: Device;
  api_key: string;
}

export interface UserInput {
  name: string;
  role: Role;
  position: string;
  condominium_ids: string[];
  email?: string;
  password?: string;
  active?: boolean;
}

export type CondominiumInput = Pick<Condominium, 'kind' | 'name' | 'address'>;

/** Notificações que o usuário quer receber. */
export interface NotifyPrefs {
  /** Caixa em nível crítico (≤ 20%) e quando volta a encher. */
  critical: boolean;
  /** Caixa em nível baixo (≤ 40%). */
  low: boolean;
  /** Sensor sem comunicação e quando volta. */
  offline: boolean;
}
