/**
 * Konteks satu panggilan method (padanan satu eksekusi Apps Script):
 *  - u     : pengguna dalam bentuk baris sheet Users (u.Email, u.Role, u.Cakupan, …)
 *  - db    : koneksi / transaksi
 *  - memo  : cache per panggilan (padanan variabel *_MEMO_ yang direset tiap eksekusi)
 */
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import type { AnyDb } from '../../legacy/book.js';
import { stampWib, type Clock } from '../../lib/time.js';
import type { Outbox } from '../../lib/mailer.js';
import type { FileStore } from '../files/store.js';
import { AppError } from '../../lib/errors.js';

export interface LUser {
  Email: string;
  Nama: string;
  Jabatan: string;
  /** Pusat | Region | SAM | SBM | Agen | Manager */
  Role: string;
  Cakupan: string;
  Status: string;
  Dibuat: string;
  'Login Terakhir': string;
  'Diubah Oleh': string;
  'Pjs SBM': string;
  _row: number;
}

export interface Ctx {
  db: AnyDb;
  u: LUser;
  env: Env;
  clock: Clock;
  log: Logger;
  memo: Map<string, unknown>;
  files: FileStore;
  outbox: Outbox;
  /** dijalankan dalam transaksi dengan kunci global (padanan LockService.getScriptLock) */
  locked<T>(fn: (c: Ctx) => Promise<T>): Promise<T>;
}

/** now_() (Code.gs:1583) */
export const now = (c: Pick<Ctx, 'clock'>) => stampWib(c.clock.now());

/** memo per panggilan */
export async function memo<T>(c: Ctx, key: string, fn: () => Promise<T>): Promise<T> {
  if (c.memo.has(key)) return c.memo.get(key) as T;
  const v = await fn();
  c.memo.set(key, v);
  return v;
}
export function forget(c: Ctx, ...keys: string[]) {
  keys.forEach((k) => c.memo.delete(k));
}

/** `throw new Error(pesan)` di kode lama -> pesan yang sama ke pengguna (HTTP 400) */
export class BizError extends AppError {
  constructor(message: string) {
    super(message, 400, 'BISNIS');
  }
}
export function fail(msg: string): never {
  throw new BizError(msg);
}
