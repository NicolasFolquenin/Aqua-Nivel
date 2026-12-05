import type { ObjectId } from 'mongodb';
import type { ShapeId } from '../lib/shapes.js';

export interface DeviceDoc {
  device_id: string;
  name: string;
  /** SHA-256 da api_key. A chave em texto puro só é exibida na criação/rotação. */
  api_key_hash: string;
  condominium_id: ObjectId | null;
  /** Torre/bloco/local dentro do condomínio (texto livre: "Torre A", "Bloco 2"...). */
  tower: string;
  /** Formato aproximado da caixa: define como o volume cresce com a altura (lib/shapes.ts). */
  shape: ShapeId;
  /** Distância do sensor até o fundo da caixa. */
  total_height_cm: number;
  /** Zona morta do sensor (distância do sensor até o nível "cheio"). */
  top_margin_cm: number;
  max_volume_liters: number;
  last_seen_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface TelemetryDoc {
  timestamp: Date;
  device_id: string;
  distance_cm: number;
  level_percent: number;
  volume_liters: number;
  rssi: number;
  uptime_s: number;
}

export type UserRole = 'admin' | 'member';

export interface UserDoc {
  email: string;
  name: string;
  password_hash: string;
  /** admin: instalador/gestor, vê e edita tudo. member: síndico, manutenção etc. (só leitura). */
  role: UserRole;
  /** Função exibida (Síndico, Manutenção, Zelador...). Não altera permissões. */
  position: string;
  /** Condomínios que um member pode ver. Ignorado para admin. */
  condominium_ids: ObjectId[];
  active: boolean;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface SessionDoc {
  /** SHA-256 do token do cookie (o token em si nunca é gravado). */
  _id: string;
  user_id: ObjectId;
  created_at: Date;
  expires_at: Date;
}

export interface CondominiumDoc {
  name: string;
  address: string;
  created_at: Date;
  updated_at: Date;
}
