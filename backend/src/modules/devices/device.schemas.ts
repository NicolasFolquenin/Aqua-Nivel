import { z } from 'zod';
import { SHAPE_IDS } from '../../lib/shapes.js';
import { objectIdSchema } from '../../lib/validation.js';

export const deviceIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{3,64}$/, 'Use 3 a 64 caracteres: letras, números, "-" ou "_"');

const totalHeight = z.number().positive().max(1000);
const topMargin = z.number().min(0).max(1000);
const maxVolume = z.number().positive().max(10_000_000);
const name = z.string().trim().min(1).max(100);
const tower = z.string().trim().max(60);
const shape = z.enum(SHAPE_IDS, { errorMap: () => ({ message: 'Formato inválido' }) });

type Dims = {
  total_height_cm?: number;
  top_margin_cm?: number;
};

const marginBelowHeight = (d: Dims) =>
  d.total_height_cm === undefined || d.top_margin_cm === undefined || d.top_margin_cm < d.total_height_cm;
const marginError = { message: 'top_margin_cm deve ser menor que total_height_cm', path: ['top_margin_cm'] };


export const createDeviceSchema = z
  .object({
    device_id: deviceIdSchema,
    name,
    condominium_id: objectIdSchema.nullable().default(null),
    tower: tower.default(''),
    /** Formato aproximado: define a curva altura → volume. */
    shape: shape.default('tanque_cilindrico'),
    total_height_cm: totalHeight,
    top_margin_cm: topMargin.default(25),
    max_volume_liters: maxVolume,
    /** Opcional: se omitida, o servidor gera uma chave aleatória. */
    api_key: z.string().min(16).max(128).optional(),
    /** Instalação com a caixa cheia: a primeira leitura do sensor define o nível 100%. */
    calibrate_on_first_reading: z.boolean().default(true),
  })
  .strict()
  .refine(marginBelowHeight, marginError);

export const updateConfigSchema = z
  .object({
    name: name.optional(),
    condominium_id: objectIdSchema.nullable().optional(),
    tower: tower.optional(),
    shape: shape.optional(),
    total_height_cm: totalHeight.optional(),
    top_margin_cm: topMargin.optional(),
    max_volume_liters: maxVolume.optional(),
    /** true: a próxima leitura válida vira o nível 100%. false: cancela. */
    calibration_pending: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'Informe ao menos um campo para atualizar',
  })
  .refine(marginBelowHeight, marginError);

export const listQuerySchema = z.object({
  condominium_id: objectIdSchema.optional(),
});

export const historyQuerySchema = z.object({
  range: z.enum(['24h', '7d']).default('24h'),
});

export type CreateDeviceInput = z.infer<typeof createDeviceSchema>;
export type UpdateConfigInput = z.infer<typeof updateConfigSchema>;
export type HistoryRange = z.infer<typeof historyQuerySchema>['range'];
