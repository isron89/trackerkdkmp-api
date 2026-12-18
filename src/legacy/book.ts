/**
 * Akses tabel dalam "bentuk sheet": baris = objek ber-key nama kolom sheet, nilai
 * berbentuk seperti getValues() lama (teks/angka/''), plus `_row` = urutan baris.
 *
 * Dengan bentuk ini logika .gs bisa diport hampir baris per baris (r[H['SAM']] ->
 * r['SAM']) sehingga flow bisnis tidak berubah, Konversi nilai: src/legacy/codec.ts.
 */
import { sql, type Kysely, type RawBuilder } from 'kysely';
import { CellError, fromDb, str, toDb as toDb0, type DbVal } from './codec.js';
import { AppError } from '../lib/errors.js';
import type { ColDef, SheetDef } from './sheets.js';

export type Val = string | number;
export type LRow = Record<string, Val> & { _row: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabel diakses dinamis per definisi sheet
export type AnyDb = Kysely<any>;

/** nilai yang tidak bisa disimpan di kolom bertipe -> pesan ke pengguna (di sheet lama tersimpan sebagai teks) */
function toDb(k: Parameters<typeof toDb0>[0], v: Parameters<typeof toDb0>[1], h = ''): DbVal {
  try {
    return toDb0(k, v);
  } catch (e) {
    if (e instanceof CellError)
      throw new AppError(`Nilai tidak valid${h ? ' di kolom ' + h : ''} (${e.reason}): ${str(v)}`, 400, 'BISNIS');
    throw e;
  }
}

const keyCol = (def: SheetDef) => (def.serial ? 'id' : 'urut');

function pickCols(def: SheetDef, headers?: readonly string[]): ColDef[] {
  if (!headers) return def.cols;
  const m = new Map(def.cols.map((c) => [c.h, c]));
  return headers.map((h) => {
    const c = m.get(h);
    if (!c) throw new Error(`kolom ${h} tidak ada di ${def.sheet}`);
    return c;
  });
}

export interface ReadOpts {
  headers?: readonly string[];
  where?: RawBuilder<unknown>;
  limit?: number;
  /** urutan terbalik (baris terbaru dulu) */
  desc?: boolean;
}

/** baca baris sheet berurutan (padanan getDataRange().getValues() + header) */
export async function readSheet(db: AnyDb, def: SheetDef, o: ReadOpts = {}): Promise<LRow[]> {
  const cols = pickCols(def, o.headers);
  const k = keyCol(def);
  const sel = sql.join([sql`${sql.ref(k)} AS "__k"`, ...cols.map((c) => sql`${sql.ref(c.c)} AS ${sql.ref(c.c)}`)]);
  const q = sql<
    Record<string, unknown>
  >`SELECT ${sel} FROM ${sql.table(def.table)} ${o.where ? sql`WHERE ${o.where}` : sql``} ORDER BY ${sql.ref(k)} ${o.desc ? sql`DESC` : sql`ASC`} ${o.limit ? sql`LIMIT ${o.limit}` : sql``}`;
  const r = await q.execute(db);
  return r.rows.map((x) => {
    const o2 = { _row: Number(x.__k) } as LRow;
    for (const c of cols) o2[c.h] = fromDb(c.k, x[c.c]);
    return o2;
  });
}

function dbValues(def: SheetDef, row: Partial<Record<string, unknown>>): [string, DbVal][] {
  const out: [string, DbVal][] = [];
  for (const c of def.cols) {
    if (!(c.h in row)) continue;
    const v = row[c.h];
    out.push([c.c, toDb(c.k, (v === undefined ? '' : v) as Parameters<typeof toDb>[1], c.h)]);
  }
  return out;
}

/** tambah baris di bawah (appendRow). Mengembalikan _row baru. */
export async function appendRow(db: AnyDb, def: SheetDef, row: Partial<Record<string, unknown>>): Promise<number> {
  const v = dbValues(def, row);
  const r = await sql<{
    k: string;
  }>`INSERT INTO ${sql.table(def.table)} (${sql.join(v.map(([c]) => sql.ref(c)))}) VALUES (${sql.join(v.map(([, x]) => x))}) RETURNING ${sql.ref(keyCol(def))}::text AS k`.execute(
    db,
  );
  return Number(r.rows[0]!.k);
}

/** tambah banyak baris sekaligus (setValues blok di bawah) */
export async function appendRows(db: AnyDb, def: SheetDef, rows: Partial<Record<string, unknown>>[]): Promise<void> {
  if (!rows.length) return;
  const cols = def.cols.filter((c) => rows.some((r) => c.h in r));
  const per = Math.max(1, Math.floor(30000 / Math.max(cols.length, 1)));
  for (let i = 0; i < rows.length; i += per) {
    const part = rows.slice(i, i + per);
    const tuples = part.map(
      (r) => sql`(${sql.join(cols.map((c) => toDb(c.k, (r[c.h] ?? '') as Parameters<typeof toDb>[1], c.h)))})`,
    );
    await sql`INSERT INTO ${sql.table(def.table)} (${sql.join(cols.map((c) => sql.ref(c.c)))}) VALUES ${sql.join(tuples)}`.execute(
      db,
    );
  }
}

/** ubah kolom tertentu pada satu baris (setValue per sel) berdasar _row */
export async function updateRow(
  db: AnyDb,
  def: SheetDef,
  rowNo: number,
  row: Partial<Record<string, unknown>>,
): Promise<void> {
  const v = dbValues(def, row);
  if (!v.length) return;
  const extra = def.table === 'kdkmp' || def.table === 'po' ? [sql`row_version = row_version + 1`] : [];
  await sql`UPDATE ${sql.table(def.table)} SET ${sql.join([...v.map(([c, x]) => sql`${sql.ref(c)} = ${x}`), ...extra])} WHERE ${sql.ref(keyCol(def))} = ${rowNo}`.execute(
    db,
  );
}

/** ubah berdasar kunci kolom (mis. ID / PO ID / Email) */
export async function updateWhere(
  db: AnyDb,
  def: SheetDef,
  keyHeader: string,
  key: string,
  row: Partial<Record<string, unknown>>,
): Promise<number> {
  const kc = def.cols.find((c) => c.h === keyHeader);
  if (!kc) throw new Error(`kunci ${keyHeader} tidak ada di ${def.sheet}`);
  const v = dbValues(def, row);
  if (!v.length) return 0;
  const extra = def.table === 'kdkmp' || def.table === 'po' ? [sql`row_version = row_version + 1`] : [];
  const r =
    await sql`UPDATE ${sql.table(def.table)} SET ${sql.join([...v.map(([c, x]) => sql`${sql.ref(c)} = ${x}`), ...extra])} WHERE ${sql.ref(kc.c)} = ${key}`.execute(
      db,
    );
  return Number(r.numAffectedRows ?? 0);
}

export async function deleteRow(db: AnyDb, def: SheetDef, rowNo: number): Promise<void> {
  await sql`DELETE FROM ${sql.table(def.table)} WHERE ${sql.ref(keyCol(def))} = ${rowNo}`.execute(db);
}

/** kolom tabel untuk header (untuk WHERE di repositori) */
export function colOf(def: SheetDef, header: string) {
  const c = def.cols.find((x) => x.h === header);
  if (!c) throw new Error(`kolom ${header} tidak ada di ${def.sheet}`);
  return sql.ref(c.c);
}
