import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

/** request_id selalu dibuat server; header masuk tidak dipercaya. */
export const requestId: RequestHandler = (req, res, next) => {
  req.requestId = randomUUID();
  res.setHeader('X-Request-ID', req.requestId);
  next();
};
