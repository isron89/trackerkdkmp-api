/**
 * Sumber data ETL: tabel penyimpanan aplikasi lama (tracker-kdkmp-gcp lib/store.js):
 *   gas_book, gas_sheet, gas_row (baris sheet, jsonb array per baris), gas_prop,
 *   gas_file, gas_folder.
 * Sumber dibaca read-only. Implementasi memori dipakai tes (dump runtime .gs asli).
 */
import pg from 'pg';
import type { Cell } from '../legacy/codec.js';
import { decodeCell } from '../legacy/codec.js';

export interface SheetRef {
  book: string;
  name: string;
  main: boolean;
}
export interface GasFile {
  id: string;
  name: string | null;
  mime: string | null;
  size: string | number | null;
  folder: string | null;
  created: string | Date | null;
  trashed: boolean | null;
}
export interface GasFolder {
  id: string;
  name: string | null;
  parent: string | null;
}

export interface GasSource {
  describe(): string;
  sheets(): Promise<SheetRef[]>;
  /** baris sheet berurutan, idx 0 = header. Dikirim per potongan agar memori terkendali. */
  rows(book: string, name: string, batch?: number): AsyncGenerator<{ idx: number; row: Cell[] }[]>;
  rowCount(book: string, name: string): Promise<number>;
  props(): Promise<Record<string, string>>;
  files(): Promise<GasFile[]>;
  folders(): Promise<GasFolder[]>;
  close(): Promise<void>;
}

export class PgGasSource implements GasSource {
  private pool: pg.Pool;
  constructor(private url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 2, options: '-c default_transaction_read_only=on' });
  }
  describe() {
    return this.url.replace(/\/\/[^@]*@/, '//***@');
  }
  async sheets() {
    const r = await this.pool.query<{ book: string; name: string; main: boolean }>(
      `SELECT s.book, s.name, COALESCE(b.main, false) AS main FROM gas_sheet s LEFT JOIN gas_book b ON b.id = s.book ORDER BY b.main DESC NULLS LAST, s.book, s.ord, s.name`,
    );
    return r.rows;
  }
  async rowCount(book: string, name: string) {
    const r = await this.pool.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM gas_row WHERE book=$1 AND sheet=$2',
      [book, name],
    );
    return Number(r.rows[0]?.n ?? 0);
  }
  async *rows(book: string, name: string, batch = 5000) {
    let from = -1;
    for (;;) {
      const r = await this.pool.query<{ idx: number; d: string }>(
        'SELECT idx, data::text AS d FROM gas_row WHERE book=$1 AND sheet=$2 AND idx > $3 ORDER BY idx LIMIT $4',
        [book, name, from, batch],
      );
      if (!r.rows.length) return;
      yield r.rows.map((x) => ({ idx: x.idx, row: (JSON.parse(x.d) as unknown[]).map(decodeCell) }));
      from = r.rows[r.rows.length - 1]!.idx;
      if (r.rows.length < batch) return;
    }
  }
  async props() {
    const r = await this.pool.query<{ k: string; v: string }>('SELECT k, v FROM gas_prop');
    return Object.fromEntries(r.rows.map((x) => [x.k, x.v]));
  }
  async files() {
    return (await this.pool.query<GasFile>('SELECT id, name, mime, size, folder, created, trashed FROM gas_file')).rows;
  }
  async folders() {
    return (await this.pool.query<GasFolder>('SELECT id, name, parent FROM gas_folder')).rows;
  }
  async close() {
    await this.pool.end();
  }
}

/** dump runtime lama (test/parity/legacy.cjs dump()) sebagai sumber */
export interface LegacyDump {
  sheets: { book: string; main: boolean; sheet: string; rows: unknown[][] }[];
  props: Record<string, string>;
  files: Record<string, GasFile>;
  folders?: Record<string, GasFolder>;
}
export class MemGasSource implements GasSource {
  constructor(private d: LegacyDump) {}
  describe() {
    return 'memori';
  }
  async sheets() {
    return Promise.resolve(this.d.sheets.map((s) => ({ book: s.book, name: s.sheet, main: s.main })));
  }
  private find(book: string, name: string) {
    return this.d.sheets.find((s) => s.book === book && s.sheet === name);
  }
  async rowCount(book: string, name: string) {
    return Promise.resolve(this.find(book, name)?.rows.length ?? 0);
  }
  async *rows(book: string, name: string, batch = 5000) {
    const s = this.find(book, name);
    if (!s) return;
    for (let i = 0; i < s.rows.length; i += batch) {
      await Promise.resolve();
      yield s.rows.slice(i, i + batch).map((row, j) => ({ idx: i + j, row: row.map(decodeCell) }));
    }
  }
  async props() {
    return Promise.resolve({ ...this.d.props });
  }
  async files() {
    return Promise.resolve(Object.values(this.d.files));
  }
  async folders() {
    return Promise.resolve(Object.values(this.d.folders ?? {}));
  }
  async close() {}
}

/**
 * Lokasi sheet per buku seperti book_() (Code.gs:1518): buku Referensi (REF_SS_ID) dan
 * Log (LOG_SS_ID) jika properti terisi, selain itu buku utama.
 * Jika sheet tidak ada di buku yang seharusnya, dicari di buku lain (dicatat).
 */
export function resolveBooks(sheets: SheetRef[], props: Record<string, string>) {
  const main = sheets.find((s) => s.main)?.book ?? props.SS_ID ?? 'MAIN';
  const byKind = { MAIN: main, REF: props.REF_SS_ID || main, LOG: props.LOG_SS_ID || main };
  return (name: string, kind: 'MAIN' | 'REF' | 'LOG'): { book: string; fallback: boolean } | null => {
    const want = byKind[kind];
    if (sheets.some((s) => s.book === want && s.name === name)) return { book: want, fallback: false };
    const other = sheets.find((s) => s.name === name);
    return other ? { book: other.book, fallback: true } : null;
  };
}
