/**
 * Uji paritas: data yang sama di runtime .gs asli dan di port TypeScript.
 *   1. runtime lama + data contoh + skenario operasional
 *   2. ETL dump-nya ke Postgres uji
 *   3. panggil method yang sama di keduanya, bandingkan hasil (setelah normalisasi yang terdokumentasi)
 */
import pg from 'pg';
import { createDb } from '../../src/lib/db.js';
import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/lib/logger.js';
import { Outbox, type MailTransport } from '../../src/lib/mailer.js';
import { MemGasSource } from '../../src/etl/source.js';
import { runEtl } from '../../src/etl/run.js';
import { FileStore, MemBlobStore } from '../../src/modules/files/store.js';
import type { CtxDeps } from '../../src/modules/core/ctxFactory.js';
import { invoke } from '../../src/modules/rpc/rpc.routes.js';
import { clearIndexCache } from '../../src/modules/lokasi/index.service.js';
import { systemClock } from '../../src/lib/time.js';
import '../../src/modules/rpc/all.js';
import { DB_URL, freshDb } from '../api/helpers.js';
import { LEGACY_SALT, legacyWithScenario, type Legacy } from './index.js';

export const FILE_KEY = 'kunci-file-uji-0123456789';
process.env.FILE_KEY = FILE_KEY; // runtime lama membaca process.env.FILE_KEY → tautan /f/ sama

export interface Parity {
  L: Legacy;
  T: Record<string, string>;
  deps: CtxDeps;
  blobs: MemBlobStore;
  sent: { to: string; subject: string; html: string }[];
  /** panggil versi lama (token sesi lama) */
  old(who: string, method: string, args?: unknown[]): { ok: true; v: unknown } | { ok: false; e: string };
  /** panggil port */
  neu(who: string, method: string, args?: unknown[]): Promise<{ ok: true; v: unknown } | { ok: false; e: string }>;
  close(): Promise<void>;
}

export async function setupParity(n = 60): Promise<Parity> {
  await freshDb();
  clearIndexCache();
  const { L, T } = legacyWithScenario(n);
  const pool = new pg.Pool({ connectionString: DB_URL, max: 2, options: '-c timezone=Asia/Jakarta' });
  const dump = L.dump();
  const s = await runEtl(new MemGasSource(dump), pool, { secrets: { AUTH_SALT: LEGACY_SALT } });
  if (s.blokir) throw new Error('ETL blokir');
  await pool.end();
  const blobs = new MemBlobStore();
  for (const [id, b64] of L.bridge.blobs) blobs.m.set(id, Buffer.from(b64, 'base64'));
  const env = loadEnv({
    NODE_ENV: 'test',
    APP_ORIGIN: 'https://app.test',
    DATABASE_URL: DB_URL,
    AUTH_SALT: LEGACY_SALT,
    FILE_KEY,
    IDX_KEY_SECRET: 'idx-uji',
    LOG_LEVEL: 'fatal',
  });
  const { db } = createDb(DB_URL, 4);
  const log = createLogger('fatal');
  const sent: Parity['sent'] = [];
  const mail: MailTransport = { send: (m) => (sent.push(m), Promise.resolve()) };
  const deps: CtxDeps = {
    db,
    env,
    clock: systemClock,
    log,
    outbox: new Outbox(db, mail, log),
    files: new FileStore(blobs, FILE_KEY, 'https://app.test'),
  };
  const mail2 = (who: string) => (who.includes('@') ? who : who + '@kdkmp.test');
  return {
    L,
    T,
    deps,
    blobs,
    sent,
    old(who, method, args = []) {
      const call = () => {
        T[who] = T[who] ?? L.login(mail2(who));
        return { ok: true as const, v: JSON.parse(JSON.stringify(L.api(T[who], method, args)) ?? 'null') as unknown };
      };
      try {
        return call();
      } catch (e) {
        const m = (e as Error).message;
        if (!m.startsWith('AUTH:')) return { ok: false, e: m };
        delete T[who]; // sesi skenario sudah logout → masuk lagi
        try {
          return call();
        } catch (e2) {
          return { ok: false, e: (e2 as Error).message };
        }
      }
    },
    async neu(who, method, args = []) {
      try {
        const v = await invoke(deps, mail2(who), method, args);
        return { ok: true, v: JSON.parse(JSON.stringify(v) ?? 'null') as unknown };
      } catch (e) {
        return { ok: false, e: (e as Error).message };
      }
    },
    async close() {
      await db.destroy();
    },
  };
}

/** hapus kunci yang memang berbeda per runtime (waktu server, versi cache) */
export function strip<T>(v: T, keys: string[]): T {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object')
      return Object.fromEntries(
        Object.entries(x as Record<string, unknown>)
          .filter(([k]) => !keys.includes(k))
          .map(([k, y]) => [k, walk(y)]),
      );
    return x;
  };
  return walk(v) as T;
}

/** ganti cap waktu 'yyyy-MM-dd HH:mm:ss' (waktu eksekusi, beda beberapa ms/detik antar runtime) */
export function noTs<T>(v: T): T {
  return JSON.parse(JSON.stringify(v).replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/g, '<ts>')) as T;
}

/** normalisasi untuk method yang menulis: id acak (PO ID, file id, tanda tangan tautan), cap waktu, kutip cellSafe_ lama (E-02) */
export function norm<T>(v: T): T {
  const s = JSON.stringify(noTs(v))
    .replace(/PO\d{14,16}/g, '<po>')
    .replace(/\b1[A-Za-z0-9]{32}\b/g, '<fid>')
    .replace(/s=[\w-]{22}/g, 's=<sig>')
    .replace(/"'([=+])/g, '"$1')
    .replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}"/g, '<tsm>"');
  return JSON.parse(s) as T;
}
