import pg from 'pg';
import { Kysely, PostgresDialect } from 'kysely';
import type { Database } from '../db/types.js';

// bigint (int8) dikembalikan sebagai string oleh pg; epoch ms aman sebagai Number.
pg.types.setTypeParser(20, (v) => v);
// date dikembalikan apa adanya ('yyyy-MM-dd').
pg.types.setTypeParser(1082, (v) => v);
// json (bukan jsonb) dikembalikan sebagai teks asli
pg.types.setTypeParser(114, (v) => v);

export type Db = Kysely<Database>;

export function createDb(url: string, max: number): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({
    connectionString: url,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // semua waktu sesi DB dalam WIB agar fungsi tanggal SQL
    options: '-c timezone=Asia/Jakarta',
  });
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  return { db, pool };
}
