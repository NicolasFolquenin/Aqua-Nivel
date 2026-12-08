import { MongoServerError, ObjectId, type Filter, type WithId } from 'mongodb';
import { env } from '../../config/env.js';
import { condominiumsCol, devicesCol, telemetryCol } from '../../db/mongo.js';
import type { DeviceDoc, TelemetryDoc } from '../../db/types.js';
import { generateApiKey, hashApiKey } from '../../lib/apiKey.js';
import { canAccessCondominium, visibleCondominiumIds, type AuthUser } from '../../lib/auth.js';
import { HttpError } from '../../lib/http.js';
import { DEFAULT_SHAPE } from '../../lib/shapes.js';
import {
  computeLevel,
  fullDistanceFor,
  levelFromWaterHeight,
  signalQuality,
  usableHeightCm,
} from '../../lib/level.js';
import type { CreateDeviceInput, HistoryRange, UpdateConfigInput } from './device.schemas.js';

const HOUR_MS = 3_600_000;
const RANGE_MS: Record<HistoryRange, number> = {
  '24h': 24 * HOUR_MS,
  '7d': 7 * 24 * HOUR_MS,
};

export function isOnline(lastSeenAt: Date | null, now = new Date()): boolean {
  if (!lastSeenAt) return false;
  return now.getTime() - lastSeenAt.getTime() <= env.OFFLINE_AFTER_MINUTES * 60_000;
}

/** Remove campos internos (hash da chave, _id) e acrescenta o status calculado. */
export function toPublicDevice(doc: WithId<DeviceDoc> | DeviceDoc, now = new Date()) {
  const online = isOnline(doc.last_seen_at, now);
  return {
    device_id: doc.device_id,
    name: doc.name,
    condominium_id: doc.condominium_id?.toHexString() ?? null,
    tower: doc.tower ?? '',
    shape: doc.shape ?? DEFAULT_SHAPE,
    total_height_cm: doc.total_height_cm,
    top_margin_cm: doc.top_margin_cm,
    usable_height_cm: usableHeightCm(doc),
    max_volume_liters: doc.max_volume_liters,
    calibration_pending: doc.calibration_pending ?? false,
    calibrated_at: doc.calibrated_at ?? null,
    last_seen_at: doc.last_seen_at,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    online,
    status: online ? ('online' as const) : ('offline' as const),
  };
}

function toPublicReading(last: TelemetryDoc, device: DeviceDoc) {
  return {
    timestamp: last.timestamp,
    distance_cm: last.distance_cm,
    ...computeLevel(last.distance_cm, device),
    rssi: last.rssi,
    signal: signalQuality(last.rssi),
    uptime_s: last.uptime_s,
  };
}

const notFound = (deviceId: string) => new HttpError(404, `Dispositivo "${deviceId}" não encontrado`);

/** Busca o dispositivo se existir E o usuário tiver acesso; senão 404 (não revela que existe). */
export async function findDeviceForUser(deviceId: string, user: AuthUser): Promise<WithId<DeviceDoc>> {
  const device = await devicesCol().findOne({ device_id: deviceId });
  if (!device || !canAccessCondominium(user, device.condominium_id)) throw notFound(deviceId);
  return device;
}

async function assertCondominiumExists(id: ObjectId | null | undefined) {
  if (id && !(await condominiumsCol().findOne({ _id: id }, { projection: { _id: 1 } }))) {
    throw new HttpError(400, 'Condomínio não encontrado', { fieldErrors: { condominium_id: ['Condomínio não encontrado'] } });
  }
}

export async function createDevice(input: CreateDeviceInput) {
  await assertCondominiumExists(input.condominium_id);

  const apiKey = input.api_key ?? generateApiKey();
  const now = new Date();
  const doc: DeviceDoc = {
    device_id: input.device_id,
    name: input.name,
    api_key_hash: hashApiKey(apiKey),
    condominium_id: input.condominium_id,
    tower: input.tower,
    shape: input.shape,
    total_height_cm: input.total_height_cm,
    top_margin_cm: input.top_margin_cm,
    max_volume_liters: input.max_volume_liters,
    calibration_pending: input.calibrate_on_first_reading,
    calibrated_at: null,
    last_seen_at: null,
    created_at: now,
    updated_at: now,
  };

  try {
    await devicesCol().insertOne(doc);
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      throw new HttpError(409, `Já existe um dispositivo com device_id "${input.device_id}"`, {
        fieldErrors: { device_id: ['Identificador já usado'] },
      });
    }
    throw err;
  }

  // A chave em texto puro só é devolvida aqui; no banco fica apenas o hash.
  return { device: toPublicDevice(doc, now), api_key: apiKey };
}

/**
 * Lista as caixas visíveis para o usuário, cada uma com a última leitura,
 * ordenadas por condomínio, torre e nome (para a visão geral agrupada por torre).
 */
export async function listDevices(user: AuthUser, condominiumId?: ObjectId) {
  const visible = visibleCondominiumIds(user);
  if (condominiumId && !canAccessCondominium(user, condominiumId)) return [];

  const filter: Filter<DeviceDoc> = condominiumId
    ? { condominium_id: condominiumId }
    : visible
      ? { condominium_id: { $in: visible } }
      : {};

  const docs = await devicesCol().find(filter).sort({ condominium_id: 1, tower: 1, name: 1 }).toArray();
  const now = new Date();

  // Uma consulta indexada por caixa (device_id + timestamp): rápida mesmo com muito histórico.
  return Promise.all(
    docs.map(async (d) => {
      const last = await telemetryCol().findOne({ device_id: d.device_id }, { sort: { timestamp: -1 } });
      return { ...toPublicDevice(d, now), reading: last ? toPublicReading(last, d) : null };
    }),
  );
}

export async function updateDeviceConfig(deviceId: string, patch: UpdateConfigInput) {
  const current = await devicesCol().findOne({ device_id: deviceId });
  if (!current) throw notFound(deviceId);
  if (patch.condominium_id !== undefined) await assertCondominiumExists(patch.condominium_id);

  const set: Partial<DeviceDoc> = {};
  for (const key of ['name', 'condominium_id', 'tower', 'shape', 'total_height_cm', 'top_margin_cm', 'max_volume_liters', 'calibration_pending'] as const) {
    if (patch[key] !== undefined) (set as Record<string, unknown>)[key] = patch[key];
  }

  const merged = { ...current, ...set };
  if (merged.top_margin_cm >= merged.total_height_cm) {
    throw new HttpError(400, 'A folga do topo deve ser menor que a altura total', {
      fieldErrors: { top_margin_cm: ['Deve ser menor que a altura total'] },
    });
  }

  const updated = await devicesCol().findOneAndUpdate(
    { device_id: deviceId },
    { $set: { ...set, updated_at: new Date() } },
    { returnDocument: 'after' },
  );
  if (!updated) throw notFound(deviceId);
  return toPublicDevice(updated);
}

/**
 * "A caixa está cheia agora": a última leitura do sensor vira o nível 100%.
 * Exige uma leitura recente (o sensor precisa estar online) e coerente com a
 * distância até o fundo cadastrada.
 */
export async function calibrateFullNow(deviceId: string) {
  const device = await devicesCol().findOne({ device_id: deviceId });
  if (!device) throw notFound(deviceId);

  const last = await telemetryCol().findOne({ device_id: deviceId }, { sort: { timestamp: -1 } });
  if (!last || !isOnline(last.timestamp)) {
    throw new HttpError(409, 'Sem leitura recente do sensor. Ligue o ESP32 e aguarde a próxima leitura.');
  }
  const full = fullDistanceFor(last.distance_cm, device);
  if (full === null) {
    throw new HttpError(
      409,
      `O sensor mediu ${last.distance_cm} cm, que não é menor que a distância até o fundo (${device.total_height_cm} cm). Confira a medida ou o sensor.`,
    );
  }

  const now = new Date();
  const updated = await devicesCol().findOneAndUpdate(
    { device_id: deviceId },
    { $set: { top_margin_cm: full, calibration_pending: false, calibrated_at: now, updated_at: now } },
    { returnDocument: 'after' },
  );
  if (!updated) throw notFound(deviceId);
  return toPublicDevice(updated, now);
}

export async function rotateApiKey(deviceId: string) {
  const apiKey = generateApiKey();
  const { matchedCount } = await devicesCol().updateOne(
    { device_id: deviceId },
    { $set: { api_key_hash: hashApiKey(apiKey), updated_at: new Date() } },
  );
  if (!matchedCount) throw notFound(deviceId);
  return { device_id: deviceId, api_key: apiKey };
}

/** Remove a caixa e todo o histórico dela. */
export async function deleteDevice(deviceId: string) {
  const { deletedCount } = await devicesCol().deleteOne({ device_id: deviceId });
  if (!deletedCount) throw notFound(deviceId);
  await telemetryCol().deleteMany({ device_id: deviceId });
}

/**
 * Estado atual do reservatório. O nível é recalculado a partir da distância crua
 * com a calibração ATUAL, para que uma correção de dimensões reflita imediatamente.
 */
export async function getLatest(device: WithId<DeviceDoc>) {
  const last = await telemetryCol().findOne({ device_id: device.device_id }, { sort: { timestamp: -1 } });
  const publicDevice = toPublicDevice(device);
  return {
    device: publicDevice,
    online: publicDevice.online,
    status: publicDevice.status,
    reading: last ? toPublicReading(last, device) : null,
  };
}

interface HourBucket {
  _id: Date;
  avg_water: number;
  min_water: number;
  max_water: number;
  avg_rssi: number;
  samples: number;
}

/**
 * Histórico agregado por hora. Cada hora da janela aparece no resultado; horas sem
 * leitura vêm com valores `null` (o gráfico mostra a lacuna em vez de inventar dados).
 */
export async function getHistory(device: WithId<DeviceDoc>, range: HistoryRange) {
  const now = new Date();
  const from = new Date(now.getTime() - RANGE_MS[range]);
  const usable = usableHeightCm(device);

  const buckets = await telemetryCol()
    .aggregate<HourBucket>([
      { $match: { device_id: device.device_id, timestamp: { $gte: from, $lte: now } } },
      {
        $project: {
          timestamp: 1,
          rssi: 1,
          // altura_agua = clamp(total_height_cm - distance_cm, 0, altura_util_maxima)
          water_cm: {
            $min: [{ $max: [{ $subtract: [device.total_height_cm, '$distance_cm'] }, 0] }, usable],
          },
        },
      },
      {
        $group: {
          _id: { $dateTrunc: { date: '$timestamp', unit: 'hour' } },
          avg_water: { $avg: '$water_cm' },
          min_water: { $min: '$water_cm' },
          max_water: { $max: '$water_cm' },
          avg_rssi: { $avg: '$rssi' },
          samples: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ])
    .toArray();

  const byHour = new Map(buckets.map((b) => [b._id.getTime(), b]));
  const firstHour = Math.floor(from.getTime() / HOUR_MS) * HOUR_MS;
  const lastHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;

  const points = [];
  for (let t = firstHour; t <= lastHour; t += HOUR_MS) {
    const b = byHour.get(t);
    if (!b) {
      points.push({
        timestamp: new Date(t),
        level_percent: null,
        volume_liters: null,
        min_level_percent: null,
        max_level_percent: null,
        avg_rssi: null,
        samples: 0,
      });
      continue;
    }
    const avg = levelFromWaterHeight(b.avg_water, device);
    points.push({
      timestamp: new Date(t),
      level_percent: avg.level_percent,
      volume_liters: avg.volume_liters,
      min_level_percent: levelFromWaterHeight(b.min_water, device).level_percent,
      max_level_percent: levelFromWaterHeight(b.max_water, device).level_percent,
      avg_rssi: Math.round(b.avg_rssi),
      samples: b.samples,
    });
  }

  return {
    device_id: device.device_id,
    range,
    bucket: 'hour' as const,
    from,
    to: now,
    max_volume_liters: device.max_volume_liters,
    points,
  };
}
