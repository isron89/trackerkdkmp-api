import { Router } from 'express';
import { sql } from 'kysely';
import type { Db } from '../../lib/db.js';

/** /livez: proses hidup. /readyz. */
export function healthRoutes(db: Db, version: string): Router {
  const r = Router();
  r.get('/livez', (_req, res) => {
    res.json({ ok: true, version });
  });
  r.get('/readyz', async (_req, res) => {
    try {
      await sql`SELECT 1`.execute(db);
      res.json({ ok: true, version });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  return r;
}
