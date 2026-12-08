import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../lib/auth.js';
import { validate } from '../../lib/http.js';
import {
  createDeviceSchema,
  deviceIdSchema,
  historyQuerySchema,
  listQuerySchema,
  updateConfigSchema,
} from './device.schemas.js';
import {
  calibrateFullNow,
  createDevice,
  deleteDevice,
  findDeviceForUser,
  getHistory,
  getLatest,
  listDevices,
  rotateApiKey,
  toPublicDevice,
  updateDeviceConfig,
} from './device.service.js';

export const deviceRouter = Router();
deviceRouter.use(requireAuth);

// ---- Leitura: admin vê tudo; síndico/manutenção só as caixas dos seus condomínios ----

deviceRouter.get('/', async (req, res) => {
  const { condominium_id } = validate(listQuerySchema, req.query);
  res.json({ devices: await listDevices(req.user!, condominium_id) });
});

deviceRouter.get('/:id', async (req, res) => {
  const id = validate(deviceIdSchema, req.params.id);
  res.json(toPublicDevice(await findDeviceForUser(id, req.user!)));
});

deviceRouter.get('/:id/latest', async (req, res) => {
  const id = validate(deviceIdSchema, req.params.id);
  res.json(await getLatest(await findDeviceForUser(id, req.user!)));
});

deviceRouter.get('/:id/history', async (req, res) => {
  const id = validate(deviceIdSchema, req.params.id);
  const { range } = validate(historyQuerySchema, req.query);
  res.json(await getHistory(await findDeviceForUser(id, req.user!), range));
});

// ---- Escrita: só administrador (instalador) ----

deviceRouter.post('/', requireAdmin, async (req, res) => {
  const input = validate(createDeviceSchema, req.body);
  res.status(201).json(await createDevice(input));
});

deviceRouter.patch('/:id/config', requireAdmin, async (req, res) => {
  const id = validate(deviceIdSchema, req.params.id);
  const patch = validate(updateConfigSchema, req.body);
  res.json(await updateDeviceConfig(id, patch));
});

deviceRouter.post('/:id/calibrate-full', requireAdmin, async (req, res) => {
  const id = validate(deviceIdSchema, req.params.id);
  res.json(await calibrateFullNow(id));
});

deviceRouter.post('/:id/rotate-key', requireAdmin, async (req, res) => {
  const id = validate(deviceIdSchema, req.params.id);
  res.json(await rotateApiKey(id));
});

deviceRouter.delete('/:id', requireAdmin, async (req, res) => {
  const id = validate(deviceIdSchema, req.params.id);
  await deleteDevice(id);
  res.status(204).end();
});
