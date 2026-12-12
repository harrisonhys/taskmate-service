import type { Request, RequestHandler } from 'express';
import { AppError } from './errors.ts';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Limiter jendela tetap, in-memory, untuk satu proses.
 * State hilang saat restart (lihat spesifikasi bab 11.2).
 */
export function createRateLimiter(opts: {
  limit: number;
  windowMs?: number;
  key: (req: Request) => string | undefined;
  now: () => number;
}): RequestHandler {
  const windowMs = opts.windowMs ?? 60_000;
  const buckets = new Map<string, Bucket>();
  let lastSweep = opts.now();

  return (req, res, next) => {
    const now = opts.now();
    if (now - lastSweep > windowMs) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
      lastSweep = now;
    }
    const key = opts.key(req);
    if (key === undefined) return next();

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > opts.limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      return next(
        new AppError(429, 'RATE_LIMITED', 'Terlalu banyak permintaan. Coba lagi nanti.', undefined, {
          'Retry-After': String(retryAfter),
        }),
      );
    }
    next();
  };
}

export const ipKey = (prefix: string) => (req: Request) => `${prefix}:${req.ip ?? 'unknown'}`;
