import { Router } from 'express';
import { validate } from '../../lib/http.js';
import { telemetryInputSchema } from './telemetry.schemas.js';
import { ingestTelemetry } from './telemetry.service.js';

export const telemetryRouter = Router();

telemetryRouter.post('/', async (req, res) => {
  const input = validate(telemetryInputSchema, req.body);
  res.status(201).json(await ingestTelemetry(input));
});
