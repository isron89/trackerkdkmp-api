import type { RequestHandler } from 'express';
import { TooManyError } from '../lib/errors.js';
import { MSG } from '../domain/auth/rules.js';
import type { Counter } from '../lib/rateLimit.js';

/**
 * Batas percobaan login per IP (server.js lama: 600 / 15 menit.
 * req.ip sudah memperhitungkan X-Forwarded-For sesuai setelan trust proxy.
 */
export function loginIpLimit(counter: Counter, max: number, windowSec: number): RequestHandler {
  return async (req, _res, next) => {
    const n = await counter.hit(`ip:${req.ip ?? '?'}`, windowSec);
    if (n > max) return next(new TooManyError(MSG.TERLALU_BANYAK_IP));
    next();
  };
}
