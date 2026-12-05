/**
 * Simula um ESP32 enviando telemetria pela API HTTP (exatamente como o firmware fará).
 * O tempo simulado é acelerado: cada envio avança SIM_MINUTES_PER_TICK minutos,
 * para que dê para ver o nível mudando no dashboard.
 *
 *   npm run simulate
 *
 * Variáveis opcionais: API_URL, DEVICE_ID, API_KEY, INTERVAL_MS, SIM_MINUTES_PER_TICK
 * (as medidas usadas no modelo físico são as da caixa demo criada pelo `npm run seed`)
 */
import { DEMO_DEVICE, TankSimulator } from './tankModel.js';

const API_URL = process.env.API_URL ?? 'http://localhost:3333';
const DEVICE_ID = process.env.DEVICE_ID ?? DEMO_DEVICE.device_id;
const API_KEY = process.env.API_KEY ?? DEMO_DEVICE.api_key;
const INTERVAL_MS = Number(process.env.INTERVAL_MS ?? 5_000);
const SIM_MINUTES_PER_TICK = Number(process.env.SIM_MINUTES_PER_TICK ?? 10);

async function main() {
  // Medidas da caixa demo (a leitura do cadastro exige login; o simulador age como o ESP32).
  const dims = DEMO_DEVICE;

  const sim = new TankSimulator(dims, 70);
  let simClock = Date.now();
  const startedAt = Date.now();

  console.log(`Enviando para ${API_URL} a cada ${INTERVAL_MS} ms (Ctrl+C para parar)`);

  const tick = async () => {
    const at = new Date(simClock);
    sim.advance(at, SIM_MINUTES_PER_TICK);
    simClock += SIM_MINUTES_PER_TICK * 60_000;

    const payload = {
      device_id: DEVICE_ID,
      api_key: API_KEY,
      distance_cm: sim.distanceCm(),
      rssi: sim.rssi(),
      uptime_s: Math.floor((Date.now() - startedAt) / 1000),
    };

    try {
      const r = await fetch(`${API_URL}/api/v1/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await r.json()) as { level_percent?: number; volume_liters?: number };
      const clock = at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      console.log(
        `[sim ${clock}] ${r.status} distance=${payload.distance_cm}cm rssi=${payload.rssi} →`,
        r.ok ? `${body.level_percent}% / ${body.volume_liters} L` : body,
      );
    } catch (err) {
      console.error('Falha ao enviar:', (err as Error).message);
    }
  };

  await tick();
  setInterval(tick, INTERVAL_MS);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
