import type { Request } from 'express';

/** Baca cookie dengan tipe aman (cookie-parser menaruhnya di req.cookies: any). */
export function cookie(req: Request, name: string): string | undefined {
  const all = req.cookies as Record<string, unknown> | undefined;
  const v = all?.[name];
  return typeof v === 'string' ? v : undefined;
}
