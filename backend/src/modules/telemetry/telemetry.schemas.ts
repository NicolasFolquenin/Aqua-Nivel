import { z } from 'zod';
import { deviceIdSchema } from '../devices/device.schemas.js';

/** Payload enviado pelo ESP32. Campos extras são ignorados (não quebram firmwares futuros). */
export const telemetryInputSchema = z.object({
  device_id: deviceIdSchema,
  api_key: z.string().min(1).max(256),
  // AJ-SR04M mede ~20–600 cm; aceitamos 0–1000 e deixamos o clamp tratar o resto.
  distance_cm: z.number().finite().min(0).max(1000),
  rssi: z.number().int().min(-127).max(0),
  uptime_s: z.number().int().min(0),
});

export type TelemetryInput = z.infer<typeof telemetryInputSchema>;
