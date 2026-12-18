import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

/**
 * Runner migrasi SQL:
 * - file db/migrations/NNNN_nama.sql dijalankan berurutan, masing-masing dalam satu transaksi;
 * - checksum disimpan; file yang sudah dijalankan kemudian diedit -> gagal;
 * - advisory lock mencegah dua proses migrasi berjalan bersamaan.
 * Di GCP dijalankan sebagai Cloud Run Job SEBELUM revisi baru menerima trafik.
 */
const LOCK_ID = 74_210_001;

export async function migrate(url: string, dir: string, log: (m: string) => void = console.log) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Map<string, string>(
      (await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM schema_migrations')).rows.map(
        (r) => [r.name, r.checksum],
      ),
    );
    const files = (await readdir(dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
    for (const f of files) {
      const sql = await readFile(path.join(dir, f), 'utf8');
      const sum = createHash('sha256').update(sql).digest('hex');
      const prev = done.get(f);
      if (prev) {
        if (prev !== sum)
          throw new Error(`Migrasi ${f} sudah dijalankan tetapi isinya berubah. Buat file migrasi baru.`);
        continue;
      }
      log(`migrasi: ${f}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [f, sum]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Migrasi ${f} gagal: ${(e as Error).message}`, { cause: e });
      }
    }
    log('migrasi: selesai');
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => undefined);
    await client.end();
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
/** folder migrasi relatif terhadap akar repo, baik dari src/ (tsx) maupun dist/src/ (build) */
export const MIGRATIONS_DIR = path.resolve(
  here,
  here.includes(`${path.sep}dist${path.sep}`) ? '../../../db/migrations' : '../../db/migrations',
);

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL belum diisi');
    process.exit(1);
  }
  migrate(url, MIGRATIONS_DIR).catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
