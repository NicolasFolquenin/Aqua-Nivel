import { ObjectId } from 'mongodb';
import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'ID inválido')
  .transform((s) => new ObjectId(s));

export const emailSchema = z.string().trim().toLowerCase().email('E-mail inválido').max(254);
