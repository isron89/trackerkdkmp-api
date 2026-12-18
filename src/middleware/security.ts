import helmet from 'helmet';
import type { RequestHandler } from 'express';

/**
 * Header keamanan API. CSP halaman diatur di repo web (nginx); API hanya
 * mengembalikan JSON/berkas, jadi CSP-nya dikunci total.
 */
export function securityHeaders(): RequestHandler {
  return helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  });
}

/** Semua respons API tidak boleh di-cache (sama dengan server lama: Cache-Control no-store). */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};
