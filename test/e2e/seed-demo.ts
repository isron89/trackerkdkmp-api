/**
 * Data demo untuk mencoba UI (jembatan UI lama) secara lokal: runtime .gs lama + data contoh + skenario
 * operasional → ETL ke DATABASE_URL, isi lampiran ke STORAGE_DIR. MENGHAPUS isi DB tujuan.
 *   DATABASE_URL=… STORAGE_DIR=./.storage npx tsx test/e2e/seed-demo.ts [jumlahLokasi]
 * Login: `npm run seed:admin:dev` (PIN), atau OTP untuk pengguna contoh (pusat@, agen@, mgr@kdkmp.test …).
 * Sesi & PIN lama dari data contoh hanya cocok bila AUTH_SALT = LEGACY_SALT ("salt-uji").
 */
import pg from 'pg';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { migrate } from '../../src/db/migrate.js';
import { runEtl } from '../../src/etl/run.js';
import { MemGasSource } from '../../src/etl/source.js';
import { LEGACY_SALT, legacyWithScenario } from '../parity/index.js';

const url = process.env.DATABASE_URL;
const dir = process.env.STORAGE_DIR ?? './.storage';
if (!url) throw new Error('DATABASE_URL wajib');
const n = Number(process.argv[2] ?? 60);

const c = new pg.Client({ connectionString: url });
await c.connect();
await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
await c.end();
await migrate(url, path.resolve('db/migrations'), () => undefined);

const { L } = legacyWithScenario(n);
const pool = new pg.Pool({ connectionString: url, max: 2, options: '-c timezone=Asia/Jakarta' });
const s = await runEtl(new MemGasSource(L.dump()), pool, { secrets: { AUTH_SALT: LEGACY_SALT } });
await pool.end();
mkdirSync(dir, { recursive: true });
for (const [id, b64] of L.bridge.blobs) writeFileSync(path.join(dir, path.basename(id)), Buffer.from(b64, 'base64'));
console.error(
  `ETL demo: ${s.sheets.reduce((a, x) => a + x.dimuat, 0)} baris, blokir=${s.blokir}; AUTH_SALT=${LEGACY_SALT}`,
);
