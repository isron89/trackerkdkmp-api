import { sql } from 'kysely';
import type { Db } from './db.js';

/**
 * Penghitung bersama di Postgres.
 */
export class Counter {
  constructor(private readonly db: Db) {}

  /** Nilai saat ini (0 jika tidak ada / sudah lewat masa berlaku). */
  async get(key: string): Promise<number> {
    const r = await this.db
      .selectFrom('rate_limit')
      .select('n')
      .where('key', '=', key)
      .where('reset_at', '>', sql<Date>`now()`)
      .executeTakeFirst();
    return r?.n ?? 0;
  }

  /** Tambah 1, kembalikan nilai baru. Jendela dimulai saat pertama kali ditambah. */
  async hit(key: string, windowSec: number): Promise<number> {
    const r = await sql<{ n: number }>`
      INSERT INTO rate_limit (key, n, reset_at) VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
      ON CONFLICT (key) DO UPDATE SET
        n        = CASE WHEN rate_limit.reset_at <= now() THEN 1 ELSE rate_limit.n + 1 END,
        reset_at = CASE WHEN rate_limit.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limit.reset_at END
      RETURNING n`.execute(this.db);
    return r.rows[0]?.n ?? 1;
  }

  /** Set nilai dengan masa berlaku baru (padanan cache.put(key, n, ttl)). */
  async set(key: string, n: number, ttlSec: number): Promise<void> {
    await sql`
      INSERT INTO rate_limit (key, n, reset_at) VALUES (${key}, ${n}, now() + make_interval(secs => ${ttlSec}))
      ON CONFLICT (key) DO UPDATE SET n = EXCLUDED.n, reset_at = EXCLUDED.reset_at`.execute(this.db);
  }

  /** Bersihkan baris kedaluwarsa (dipanggil job). */
  async purge(): Promise<number> {
    const r = await this.db
      .deleteFrom('rate_limit')
      .where('reset_at', '<=', sql<Date>`now()`)
      .executeTakeFirst();
    return Number(r.numDeletedRows);
  }
}
