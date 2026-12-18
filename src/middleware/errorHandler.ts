import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

/** Format error tunggal: { error: { code, message, details?, requestId } } */
export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Alamat tidak ditemukan.' } });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = typeof req.id === 'string' || typeof req.id === 'number' ? String(req.id) : '';
  if (err instanceof AppError) {
    if (err.status >= 500) req.log?.error({ err }, err.message);
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details, requestId } });
    return;
  }
  if ((err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Ukuran permintaan terlalu besar', requestId } });
    return;
  }
  if ((err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Format permintaan tidak valid.', requestId } });
    return;
  }
  req.log?.error({ err }, 'kesalahan tidak terduga');
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Terjadi kesalahan di server. Coba lagi.', requestId } });
};
