import { MongoClient, type Collection, type Db } from 'mongodb';
import { env } from '../config/env.js';
import type {
  CondominiumDoc,
  DeviceDoc,
  PushSubscriptionDoc,
  SessionDoc,
  SettingDoc,
  TelemetryDoc,
  UserDoc,
} from './types.js';

export const DEVICES = 'devices';
export const TELEMETRY = 'telemetry';
export const USERS = 'users';
export const SESSIONS = 'sessions';
export const CONDOMINIUMS = 'condominiums';
export const PUSH_SUBSCRIPTIONS = 'push_subscriptions';
export const SETTINGS = 'settings';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectMongo(uri = env.MONGODB_URI, dbName = env.MONGODB_DB): Promise<Db> {
  if (db) return db;

  client = new MongoClient(uri, { serverSelectionTimeoutMS: 5_000 });
  await client.connect();
  db = client.db(dbName);

  await ensureSchema(db);
  console.log(`[mongo] conectado em ${dbName}`);
  return db;
}

export async function disconnectMongo(): Promise<void> {
  await client?.close();
  client = null;
  db = null;
}

function getDb(): Db {
  if (!db) throw new Error('MongoDB não conectado. Chame connectMongo() antes.');
  return db;
}

export const devicesCol = (): Collection<DeviceDoc> => getDb().collection<DeviceDoc>(DEVICES);
export const telemetryCol = (): Collection<TelemetryDoc> => getDb().collection<TelemetryDoc>(TELEMETRY);
export const usersCol = (): Collection<UserDoc> => getDb().collection<UserDoc>(USERS);
export const sessionsCol = (): Collection<SessionDoc> => getDb().collection<SessionDoc>(SESSIONS);
export const condominiumsCol = (): Collection<CondominiumDoc> =>
  getDb().collection<CondominiumDoc>(CONDOMINIUMS);

export const pushSubscriptionsCol = (): Collection<PushSubscriptionDoc> =>
  getDb().collection<PushSubscriptionDoc>(PUSH_SUBSCRIPTIONS);
export const settingsCol = (): Collection<SettingDoc> => getDb().collection<SettingDoc>(SETTINGS);

export async function pingMongo(): Promise<boolean> {
  try {
    await getDb().command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Cria as coleções e índices na primeira execução (idempotente).
 * `telemetry` é uma Time Series Collection: o MongoDB agrupa as leituras de cada
 * device_id em buckets por tempo, o que reduz muito o espaço e acelera consultas por janela.
 */
async function ensureSchema(database: Db): Promise<void> {
  const existing = new Set(
    (await database.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name),
  );

  if (!existing.has(TELEMETRY)) {
    await database.createCollection(TELEMETRY, {
      timeseries: {
        timeField: 'timestamp',
        metaField: 'device_id',
        granularity: 'minutes',
      },
      ...(env.TELEMETRY_RETENTION_DAYS > 0
        ? { expireAfterSeconds: env.TELEMETRY_RETENTION_DAYS * 86_400 }
        : {}),
    });
    console.log(`[mongo] time series collection "${TELEMETRY}" criada`);
  }

  await database.collection(DEVICES).createIndex({ device_id: 1 }, { unique: true });
  await database.collection(DEVICES).createIndex({ condominium_id: 1, tower: 1, name: 1 });
  await database.collection(TELEMETRY).createIndex({ device_id: 1, timestamp: -1 });
  await database.collection(USERS).createIndex({ email: 1 }, { unique: true });
  // Sessões expiram sozinhas: o MongoDB apaga o documento quando expires_at passa.
  await database.collection(SESSIONS).createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
  await database.collection(SESSIONS).createIndex({ user_id: 1 });
  await database.collection(PUSH_SUBSCRIPTIONS).createIndex({ endpoint: 1 }, { unique: true });
  await database.collection(PUSH_SUBSCRIPTIONS).createIndex({ user_id: 1 });
}
