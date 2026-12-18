import { Router, type RequestHandler } from 'express';
import { OAuth2Client } from 'google-auth-library';
import type { Env } from '../../config/env.js';
import { AppError, AuthError, ForbiddenError } from '../../lib/errors.js';

export type JobFn = () => Promise<unknown>;

/**
 * Job terjadwal (Cloud Scheduler -> HTTP POST + token OIDC).
 * Pengganti /cron/:fn + X-Admin-Key lama. Tidak ada endpoint "jalankan fungsi apa saja"
 * (/admin/run lama tidak dibawa). Di development (tanpa JOB_OIDC_AUDIENCE) hanya
 * dapat dipanggil dari localhost.
 */
export function oidcGuard(env: Env): RequestHandler {
  const client = new OAuth2Client();
  return async (req, _res, next) => {
    if (!env.JOB_OIDC_AUDIENCE) {
      if (env.NODE_ENV !== 'production' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip ?? ''))
        return next();
      return next(new ForbiddenError('Job hanya dapat dipanggil oleh Cloud Scheduler.'));
    }
    const m = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
    if (!m?.[1]) return next(new AuthError('AUTH: token job tidak ada'));
    try {
      const ticket = await client.verifyIdToken({ idToken: m[1], audience: env.JOB_OIDC_AUDIENCE });
      const p = ticket.getPayload();
      if (!p?.email_verified || p.email !== env.JOB_INVOKER_SA)
        return next(new ForbiddenError('Pemanggil job tidak diizinkan.'));
      next();
    } catch {
      next(new AuthError('AUTH: token job tidak valid'));
    }
  };
}

export function jobRoutes(env: Env, jobs: Record<string, JobFn>): Router {
  const r = Router();
  r.post('/:name', oidcGuard(env), async (req, res) => {
    const fn = jobs[String(req.params.name)];
    if (!fn) throw new AppError('Job tidak dikenal.', 404, 'NOT_FOUND');
    const t = Date.now();
    const result = await fn();
    req.log.info({ job: req.params.name, ms: Date.now() - t, result }, 'job selesai');
    res.json({ ok: true, result });
  });
  return r;
}
