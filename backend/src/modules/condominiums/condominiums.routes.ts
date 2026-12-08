import { Router } from 'express';
import type { WithId } from 'mongodb';
import { z } from 'zod';
import { condominiumsCol, devicesCol, usersCol } from '../../db/mongo.js';
import { PLACE_KINDS, type CondominiumDoc } from '../../db/types.js';
import { canAccessCondominium, requireAdmin, requireAuth, visibleCondominiumIds } from '../../lib/auth.js';
import { HttpError, validate } from '../../lib/http.js';
import { objectIdSchema } from '../../lib/validation.js';

export const condominiumsRouter = Router();
condominiumsRouter.use(requireAuth);

const condoSchema = z
  .object({
    kind: z.enum(PLACE_KINDS, { errorMap: () => ({ message: 'Tipo inválido' }) }).default('condominio'),
    name: z.string().trim().min(1).max(120),
    address: z.string().trim().max(250).default(''),
  })
  .strict();

const toPublic = (c: WithId<CondominiumDoc>, deviceCount?: number) => ({
  id: c._id.toHexString(),
  kind: c.kind ?? ('condominio' as const),
  name: c.name,
  address: c.address,
  created_at: c.created_at,
  ...(deviceCount !== undefined ? { device_count: deviceCount } : {}),
});

/** Admin vê todos; os demais, só os condomínios a que têm acesso. */
condominiumsRouter.get('/', async (req, res) => {
  const ids = visibleCondominiumIds(req.user!);
  const condos = await condominiumsCol()
    .find(ids ? { _id: { $in: ids } } : {})
    .sort({ name: 1 })
    .toArray();

  const counts = await devicesCol()
    .aggregate<{ _id: unknown; n: number }>([
      { $match: { condominium_id: { $in: condos.map((c) => c._id) } } },
      { $group: { _id: '$condominium_id', n: { $sum: 1 } } },
    ])
    .toArray();
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));

  res.json({ condominiums: condos.map((c) => toPublic(c, byId.get(String(c._id)) ?? 0)) });
});

condominiumsRouter.get('/:id', async (req, res) => {
  const id = validate(objectIdSchema, req.params.id);
  if (!canAccessCondominium(req.user!, id)) throw new HttpError(404, 'Condomínio não encontrado');
  const condo = await condominiumsCol().findOne({ _id: id });
  if (!condo) throw new HttpError(404, 'Condomínio não encontrado');
  res.json({ condominium: toPublic(condo) });
});

condominiumsRouter.post('/', requireAdmin, async (req, res) => {
  const input = validate(condoSchema, req.body);
  const now = new Date();
  const doc: CondominiumDoc = { ...input, created_at: now, updated_at: now };
  const { insertedId } = await condominiumsCol().insertOne(doc);
  res.status(201).json({ condominium: toPublic({ ...doc, _id: insertedId }, 0) });
});

condominiumsRouter.patch('/:id', requireAdmin, async (req, res) => {
  const id = validate(objectIdSchema, req.params.id);
  const input = validate(condoSchema.partial(), req.body);
  const updated = await condominiumsCol().findOneAndUpdate(
    { _id: id },
    { $set: { ...input, updated_at: new Date() } },
    { returnDocument: 'after' },
  );
  if (!updated) throw new HttpError(404, 'Condomínio não encontrado');
  res.json({ condominium: toPublic(updated) });
});

/** Só exclui condomínio vazio, para não deixar caixas órfãs por engano. */
condominiumsRouter.delete('/:id', requireAdmin, async (req, res) => {
  const id = validate(objectIdSchema, req.params.id);
  if (await devicesCol().countDocuments({ condominium_id: id })) {
    throw new HttpError(409, 'Mova ou exclua as caixas deste condomínio antes');
  }
  const { deletedCount } = await condominiumsCol().deleteOne({ _id: id });
  if (!deletedCount) throw new HttpError(404, 'Condomínio não encontrado');
  await usersCol().updateMany({ condominium_ids: id }, { $pull: { condominium_ids: id } });
  res.status(204).end();
});
