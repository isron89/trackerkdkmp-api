/**
 * Isi DB Postgres dengan tabel gas_* seperti aplikasi lama (tracker-kdkmp-gcp lib/store.js) dari data contoh
 * runtime .gs + skenario. Dipakai untuk mencoba infra/migrasi-data.sh secara lokal. MENGHAPUS tabel gas_*.
 *   LEGACY_DATABASE_URL=postgres://…/kdkmp_lama npx tsx test/e2e/seed-legacy-pg.ts [jumlahLokasi]
 */
import pg from 'pg';
import { legacyWithScenario } from '../parity/index.js';

const url = process.env.LEGACY_DATABASE_URL;
if (!url) throw new Error('LEGACY_DATABASE_URL wajib');
const n = Number(process.argv[2] ?? 60);
const { L } = legacyWithScenario(n);
const d = L.dump();
const c = new pg.Client({ connectionString: url });
await c.connect();
await c.query(`
DROP TABLE IF EXISTS gas_book, gas_sheet, gas_row, gas_prop, gas_file, gas_folder, gas_lease;
CREATE TABLE gas_book (id text PRIMARY KEY, title text, main boolean DEFAULT false);
CREATE TABLE gas_sheet (book text, name text, ord int DEFAULT 0, nrows int DEFAULT 0, updated timestamptz DEFAULT now(), PRIMARY KEY (book, name));
CREATE TABLE gas_row (book text, sheet text, idx int, data jsonb, PRIMARY KEY (book, sheet, idx));
CREATE TABLE gas_prop (k text PRIMARY KEY, v text);
CREATE TABLE gas_file (id text PRIMARY KEY, name text, mime text, size bigint, folder text, created timestamptz DEFAULT now(), trashed boolean DEFAULT false, migrated boolean DEFAULT false);
CREATE TABLE gas_folder (id text PRIMARY KEY, name text, parent text);
CREATE TABLE gas_lease (id int PRIMARY KEY, epoch bigint, host text, since timestamptz DEFAULT now());`);
await c.query('BEGIN');
const books = new Map<string, boolean>();
let ord = 0;
for (const s of d.sheets) {
  books.set(s.book, (books.get(s.book) ?? false) || s.main);
  await c.query('INSERT INTO gas_sheet (book, name, ord, nrows) VALUES ($1,$2,$3,$4)', [
    s.book,
    s.sheet,
    ord++,
    s.rows.length,
  ]);
  for (let i = 0; i < s.rows.length; i++)
    await c.query('INSERT INTO gas_row (book, sheet, idx, data) VALUES ($1,$2,$3,$4)', [
      s.book,
      s.sheet,
      i,
      JSON.stringify(s.rows[i]),
    ]);
}
for (const [id, main] of books) await c.query('INSERT INTO gas_book (id, title, main) VALUES ($1,$1,$2)', [id, main]);
for (const [k, v] of Object.entries(d.props)) await c.query('INSERT INTO gas_prop (k, v) VALUES ($1,$2)', [k, v]);
for (const f of Object.values(d.files))
  await c.query('INSERT INTO gas_file (id, name, mime, size, folder, created, trashed) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
    f.id,
    f.name,
    f.mime,
    f.size,
    f.folder,
    f.created ?? new Date(),
    !!f.trashed,
  ]);
for (const f of Object.values(d.folders ?? {}))
  await c.query('INSERT INTO gas_folder (id, name, parent) VALUES ($1,$2,$3)', [f.id, f.name, f.parent]);
await c.query('COMMIT');
await c.end();
console.error(
  `gas_* terisi: ${d.sheets.length} sheet, ${Object.keys(d.props).length} prop, ${Object.keys(d.files).length} file`,
);
