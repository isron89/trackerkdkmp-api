import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { CookieOptions, RequestHandler, Response } from 'express';
import { ForbiddenError } from '../lib/errors.js';
import type { Env } from '../config/env.js';
import { cookie } from '../lib/cookies.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfCookieOptions(env: Env): CookieOptions {
  // Sengaja TIDAK HttpOnly: frontend membaca nilainya lalu mengirim ulang di header X-CSRF-Token.
  return { httpOnly: false, secure: env.COOKIE_SECURE, sameSite: 'strict', path: '/' };
}

export function issueCsrf(res: Response, env: Env): string {
  const t = randomBytes(24).toString('base64url');
  res.cookie(env.CSRF_COOKIE, t, csrfCookieOptions(env));
  return t;
}

/**
 * Proteksi CSRF layered untuk permintaan yang mengubah data:
 * 1) cookie sesi SameSite=Strict; 2) header Origin harus sama dengan APP_ORIGIN;
 * 3) double-submit token: header X-CSRF-Token = cookie CSRF.
 */
export function csrfProtect(env: Env): RequestHandler {
  const origin = new URL(env.APP_ORIGIN).origin;
  return (req, _res, next) => {
    if (SAFE.has(req.method)) return next();
    const o = req.get('origin');
    if (o && o !== origin) return next(new ForbiddenError('Permintaan ditolak (origin tidak dikenal).'));
    const c = cookie(req, env.CSRF_COOKIE) ?? '';
    const h = String(req.get('x-csrf-token') ?? '');
    const ok = c.length > 0 && c.length === h.length && timingSafeEqual(Buffer.from(c), Buffer.from(h));
    if (!ok) return next(new ForbiddenError('Sesi halaman kedaluwarsa. Muat ulang halaman lalu coba lagi.'));
    next();
  };
}
