import type { RequestHandler } from 'express';
import { AuthError, ForbiddenError } from '../lib/errors.js';
import { MGR_API, MSG } from '../domain/auth/rules.js';

/**
 * Pemeriksa hak akses (Auth.gs:321–416). Pesan sama dengan versi lama
 * (termasuk P-04: requirePusat_ memakai pesan "mengelola pengguna" untuk semua aksi).
 */
const need = (req: Parameters<RequestHandler>[0]) => {
  if (!req.user) throw new AuthError(MSG.AUTH_BELUM);
  return req.user;
};

export const requirePusat: RequestHandler = (req, _res, next) => {
  if (need(req).role !== 'Pusat')
    return next(new ForbiddenError('Hanya pengguna Pusat yang dapat mengelola pengguna.'));
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  const r = need(req).role;
  if (r !== 'Pusat' && r !== 'Region')
    return next(new ForbiddenError('Hanya pengguna Pusat atau Region yang dapat mengelola pengguna.'));
  next();
};

export const denyAgen: RequestHandler = (req, _res, next) => {
  if (need(req).role === 'Agen') return next(new ForbiddenError('Menu ini tidak tersedia untuk akun agen.'));
  next();
};

/**
 * Role Manager hanya boleh memakai method di MGR_API_. Setiap route memberi nama
 * method lama-nya, sehingga daftar izin tetap satu sumber (domain/auth/rules.ts).
 */
export const legacyMethod =
  (method: string): RequestHandler =>
  (req, _res, next) => {
    if (need(req).role === 'Manager' && !MGR_API.has(method)) return next(new ForbiddenError(MSG.MANAGER_DITOLAK));
    next();
  };
