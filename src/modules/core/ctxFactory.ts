/** Pembuat Ctx untuk setiap panggilan method. */
import { sql } from 'kysely';
import type { Logger } from 'pino';
import type { Env } from '../../config/env.js';
import type { AnyDb } from '../../legacy/book.js';
import type { Clock } from '../../lib/time.js';
import type { Outbox } from '../../lib/mailer.js';
import { AuthError } from '../../lib/errors.js';
import { FileStore, GcsBlobStore, LocalBlobStore, MemBlobStore } from '../files/store.js';
import { normEmail } from '../../legacy/gas.js';
import type { Ctx, LUser } from './ctx.js';
import { usersMap } from './data.js';

export interface CtxDeps {
  db: AnyDb;
  env: Env;
  clock: Clock;
  log: Logger;
  outbox: Outbox;
  files: FileStore;
}

/** kunci global (padanan LockService.getScriptLock): satu penulis sekaligus */
const LOCK_KEY = 4_206_2026;

export function fileStoreFromEnv(env: Env): FileStore {
  const blobs = env.GCS_BUCKET
    ? new GcsBlobStore(env.GCS_BUCKET, env.GCS_PREFIX)
    : env.STORAGE_DIR
      ? new LocalBlobStore(env.STORAGE_DIR)
      : new MemBlobStore();
  return new FileStore(blobs, env.FILE_KEY, env.APP_ORIGIN.replace(/\/$/, ''));
}

export function baseCtx(d: CtxDeps, u: LUser): Ctx {
  const c: Ctx = {
    db: d.db,
    u,
    env: d.env,
    clock: d.clock,
    log: d.log,
    memo: new Map(),
    files: d.files,
    outbox: d.outbox,
    async locked(fn) {
      // sudah di dalam transaksi berkunci -> jalankan langsung (kunci lama juga re-entrant per eksekusi)
      if (c.memo.get('__locked')) return fn(c);
      return d.db.transaction().execute(async (trx) => {
        await sql`SELECT pg_advisory_xact_lock(${LOCK_KEY})`.execute(trx);
        const inner: Ctx = { ...c, db: trx, memo: new Map([['__locked', true]]) };
        inner.locked = (f) => f(inner);
        return fn(inner);
      });
    },
  };
  return c;
}

/** Ctx untuk pengguna yang sudah lolos sesi; baris Users dibaca ulang (padanan usersMap_()[s.e]) */
export async function userCtx(d: CtxDeps, email: string): Promise<Ctx> {
  const sys = baseCtx(d, { Email: '', Role: '' } as LUser);
  const u = (await usersMap(sys))[normEmail(email)];
  if (!u || u.Status !== 'Aktif') throw new AuthError('AUTH: akun tidak aktif');
  const c = baseCtx(d, u);
  c.memo = sys.memo; // usersMap sudah termuat
  return c;
}
