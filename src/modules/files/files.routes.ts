/** GET /f/:id?s=…  — tautan lampiran bertanda tangan (server.js:331 lama), format tautan sama -> tautan lama tetap berlaku */
import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import type { AnyDb } from '../../legacy/book.js';
import type { FileStore } from './store.js';
import { INLINE_OK } from './files.service.js';

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function fileRoutes(db: AnyDb, files: FileStore): Router {
  const r = Router();
  r.get('/f/:id', async (req, res) => {
    const id = String(req.params.id);
    const s = typeof req.query.s === 'string' ? req.query.s : '';
    const txt = (code: number, msg: string) => res.status(code).type('text/plain; charset=utf-8').send(msg);
    if (!/^[\w-]{1,80}$/.test(id) || !same(s, files.sign(id))) return txt(404, 'File tidak ditemukan');
    const m = await files.meta(db, id);
    if (!m) return txt(404, 'File tidak ditemukan');
    const buf = await files.blobs.get(id);
    if (!buf) return txt(404, 'Isi file tidak ditemukan');
    const mime = String(m.mime || '').toLowerCase();
    const inl = INLINE_OK.has(mime) && !req.query.dl;
    res.setHeader('Content-Type', inl ? mime : 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      (inl ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(m.name || id),
    );
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!(mime === 'application/pdf' && inl))
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      );
    res.send(buf);
  });
  return r;
}
