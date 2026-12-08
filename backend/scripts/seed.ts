/**
 * Dados de demonstração para desenvolvimento local (escreve direto no MongoDB):
 *  - condomínio "Residencial Demonstração" com 2 torres e 4 caixas de 10.000 L
 *  - 7 dias de telemetria por caixa (uma leitura a cada 5 min)
 *  - usuário síndico de exemplo, com acesso só a esse condomínio
 *
 *   npm run seed
 *
 * Idempotente: reaproveita o que já existe e recria apenas a telemetria das caixas demo.
 * O administrador vem de ADMIN_EMAIL/ADMIN_PASSWORD no .env.
 */
import { connectMongo, condominiumsCol, devicesCol, disconnectMongo, telemetryCol, usersCol } from '../src/db/mongo.js';
import type { TelemetryDoc } from '../src/db/types.js';
import { computeLevel } from '../src/lib/level.js';
import { hashPassword } from '../src/lib/password.js';
import { createDevice } from '../src/modules/devices/device.service.js';
import { bootstrapAdmin } from '../src/modules/users/users.routes.js';
import { DEMO_DEVICE, TankSimulator } from './tankModel.js';

const STEP_MIN = 5;
const DAYS = 7;
const CONDO_NAME = 'Residencial Demonstração';
const SINDICO = { email: 'sindico@demo.local', password: 'demo12345' };

const TANKS = [
  { device_id: DEMO_DEVICE.device_id, name: DEMO_DEVICE.name, tower: DEMO_DEVICE.tower, start: 85, scale: 1, api_key: DEMO_DEVICE.api_key },
  { device_id: 'demo-torre-a-2', name: 'Superior 2', tower: 'Torre A', start: 70, scale: 1.1 },
  { device_id: 'demo-torre-b-1', name: 'Superior 1', tower: 'Torre B', start: 60, scale: 1.5 },
  { device_id: 'demo-torre-b-2', name: 'Superior 2', tower: 'Torre B', start: 90, scale: 0.7 },
];

async function main() {
  await connectMongo();
  await bootstrapAdmin();

  let condo = await condominiumsCol().findOne({ name: CONDO_NAME });
  if (!condo) {
    const now = new Date();
    const { insertedId } = await condominiumsCol().insertOne({ name: CONDO_NAME, address: 'Rua Exemplo, 100', created_at: now, updated_at: now });
    condo = await condominiumsCol().findOne({ _id: insertedId });
    console.log(`Condomínio "${CONDO_NAME}" criado.`);
  }
  if (!condo) throw new Error('Falha ao criar o condomínio');

  if (!(await usersCol().findOne({ email: SINDICO.email }))) {
    const now = new Date();
    await usersCol().insertOne({
      email: SINDICO.email,
      name: 'Síndico Demonstração',
      password_hash: await hashPassword(SINDICO.password),
      role: 'member',
      position: 'Síndico',
      condominium_ids: [condo._id],
      active: true,
      last_login_at: null,
      created_at: now,
      updated_at: now,
    });
    console.log(`Usuário ${SINDICO.email} criado.`);
  }

  for (const tank of TANKS) {
    let device = await devicesCol().findOne({ device_id: tank.device_id });
    if (!device) {
      await createDevice({
        device_id: tank.device_id,
        name: tank.name,
        condominium_id: condo._id,
        tower: tank.tower,
        shape: 'tanque_cilindrico',
        // O simulador já envia leituras coerentes com a folga de 30 cm.
        calibrate_on_first_reading: false,
        total_height_cm: DEMO_DEVICE.total_height_cm,
        top_margin_cm: DEMO_DEVICE.top_margin_cm,
        max_volume_liters: DEMO_DEVICE.max_volume_liters,
        ...(tank.api_key ? { api_key: tank.api_key } : {}),
      });
      device = await devicesCol().findOne({ device_id: tank.device_id });
    }
    if (!device) throw new Error(`Falha ao criar ${tank.device_id}`);

    await telemetryCol().deleteMany({ device_id: device.device_id });
    const sim = new TankSimulator(device, tank.start, tank.scale);
    const end = Date.now();
    const docs: TelemetryDoc[] = [];
    let uptime = 0;
    for (let t = end - DAYS * 24 * 3_600_000; t <= end; t += STEP_MIN * 60_000) {
      const at = new Date(t);
      sim.advance(at, STEP_MIN);
      const distance = sim.distanceCm();
      const level = computeLevel(distance, device);
      uptime += STEP_MIN * 60;
      docs.push({
        timestamp: at,
        device_id: device.device_id,
        distance_cm: distance,
        level_percent: level.level_percent,
        volume_liters: level.volume_liters,
        rssi: sim.rssi(),
        uptime_s: uptime,
      });
    }
    await telemetryCol().insertMany(docs, { ordered: false });
    const last = docs[docs.length - 1]!;
    await devicesCol().updateOne({ device_id: device.device_id }, { $set: { last_seen_at: last.timestamp } });
    console.log(`${tank.tower} / ${tank.name}: ${docs.length} leituras, último nível ${last.level_percent}%`);
  }

  console.log(`\nSíndico de teste: ${SINDICO.email} / ${SINDICO.password}`);
  console.log(`Simulador: device_id=${DEMO_DEVICE.device_id} api_key=${DEMO_DEVICE.api_key}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(disconnectMongo);
