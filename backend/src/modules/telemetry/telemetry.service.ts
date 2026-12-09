import { devicesCol, telemetryCol } from '../../db/mongo.js';
import { verifyApiKey } from '../../lib/apiKey.js';
import { HttpError } from '../../lib/http.js';
import { computeLevel, fullDistanceFor } from '../../lib/level.js';
import { handleReading } from '../alerts/alerts.service.js';
import type { TelemetryInput } from './telemetry.schemas.js';

export async function ingestTelemetry(input: TelemetryInput) {
  const device = await devicesCol().findOne({ device_id: input.device_id });

  // Mesma resposta para "dispositivo inexistente" e "chave errada": não revela quais IDs existem.
  if (!device || !verifyApiKey(input.api_key, device.api_key_hash)) {
    throw new HttpError(401, 'device_id ou api_key inválidos');
  }

  const now = new Date();

  // Caixa recém-instalada (cheia): esta leitura define o nível 100%. O filtro com
  // calibration_pending garante que duas leituras simultâneas não calibrem duas vezes.
  // Leitura incoerente (além do fundo) não calibra: fica pendente até o instalador corrigir.
  if (device.calibration_pending) {
    const full = fullDistanceFor(input.distance_cm, device);
    if (full !== null) {
      const { modifiedCount } = await devicesCol().updateOne(
        { _id: device._id, calibration_pending: true },
        { $set: { top_margin_cm: full, calibration_pending: false, calibrated_at: now, updated_at: now } },
      );
      if (modifiedCount) Object.assign(device, { top_margin_cm: full, calibration_pending: false, calibrated_at: now });
    }
  }

  const level = computeLevel(input.distance_cm, device);

  await telemetryCol().insertOne({
    timestamp: now,
    device_id: device.device_id,
    distance_cm: input.distance_cm,
    level_percent: level.level_percent,
    volume_liters: level.volume_liters,
    rssi: input.rssi,
    uptime_s: input.uptime_s,
  });

  await devicesCol().updateOne({ _id: device._id }, { $set: { last_seen_at: now } });

  // Notificações (nível crítico/baixo, sensor voltou) em segundo plano: não atrasa a resposta.
  void handleReading(device, level);

  // Resposta enxuta: o ESP32 tem pouca RAM para parsear JSON.
  return {
    ok: true,
    timestamp: now,
    level_percent: level.level_percent,
    volume_liters: level.volume_liters,
  };
}
