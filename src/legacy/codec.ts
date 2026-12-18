/**
 * Konversi nilai sel sheet lama = nilai kolom PostgreSQL (aturan E-02..E-06, 06 §5).
 *
 * "Bentuk lama" = nilai seperti yang dibaca kode .gs dari sheet (getValues) setelah
 * dinormalisasi: teks, angka, atau '' untuk kosong. Tanggal selalu teks 'yyyy-MM-dd',
 * waktu selalu teks WIB. Fungsi port membaca baris dalam bentuk ini sehingga logika
 * bisnis bisa disalin apa adanya dari .gs.
 */
import type { Kind } from './sheets.js';
import { stampWib } from '../lib/time.js';

export type Cell = string | number | boolean | Date | null | undefined | { $d: string };
export type DbVal = string | number | boolean | null;
type Prim = string | number | boolean | Date | null | undefined;

/** sel (termasuk bentuk tersandi {$d}) -> nilai primitif */
function prim(raw: Cell): Prim {
  if (raw instanceof Date || raw === null || raw === undefined || typeof raw !== 'object') return raw;
  return new Date(String(raw.$d));
}

export class CellError extends Error {
  constructor(
    readonly reason: string,
    readonly value: unknown,
  ) {
    super(reason);
  }
}

/** sel gas_row (enc) -> nilai JS seperti getValues: {$d} menjadi Date */
export function decodeCell(v: unknown): Cell {
  if (v && typeof v === 'object' && '$d' in v) return new Date(String(v.$d));
  return v === null || v === undefined ? '' : (v as Cell);
}

/** E-02: padanan cellUnsafe_ — awalan ' sebelum = atau + dibuang */
export function unquote(s: string): string {
  return s.charCodeAt(0) === 39 && /^'[=+]/.test(s) ? s.substring(1) : s;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** padanan bulkDate_ (Trx.gs:493) untuk serial Excel */
function excelSerial(n: number): string | null {
  if (!(n >= 20000 && n <= 80000)) return null;
  const d = new Date(Math.round((n - 25569) * 864e5));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const RE_TS = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
const RE_NUM = /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

function validYmd(y: string, m: string, d: string): boolean {
  const dt = new Date(Date.UTC(+y, +m - 1, +d));
  return dt.getUTCFullYear() === +y && dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d;
}

/** sel lama -> nilai parameter SQL. Melempar CellError jika tidak bisa dikonversi (etl_reject). */
export function toDb(kind: Kind, raw: Cell): DbVal {
  const v = prim(raw);
  if (kind === 'ya') return String(v ?? '') === 'Ya';
  if (v === null || v === undefined || v === '') return null;
  switch (kind) {
    case 't': {
      if (v instanceof Date) return stampWib(v); // padanan str_(Date)
      const s = unquote(String(v));
      return s === '' ? null : s;
    }
    case 'n':
    case 'i': {
      if (v instanceof Date) throw new CellError('tanggal di kolom angka', raw);
      if (typeof v === 'boolean') throw new CellError('boolean di kolom angka', raw);
      const s = typeof v === 'number' ? v : String(v).trim();
      if (s === '') return null;
      if (typeof s === 'string' && !RE_NUM.test(s)) throw new CellError('bukan angka', raw);
      const n = Number(s);
      if (!Number.isFinite(n)) throw new CellError('bukan angka', raw);
      if (kind === 'i' && !Number.isInteger(n)) throw new CellError('bukan bilangan bulat', raw);
      return n;
    }
    case 'd': {
      if (v instanceof Date) return stampWib(v).substring(0, 10);
      if (typeof v === 'number') {
        const s = excelSerial(v);
        if (!s) throw new CellError('angka bukan tanggal Excel', raw);
        return s;
      }
      const s = String(v).trim();
      if (s === '') return null;
      if (/^\d{5}(\.\d+)?$/.test(s)) {
        const x = excelSerial(Number(s));
        if (x) return x;
      }
      const m = RE_TS.exec(s);
      if (!m || !validYmd(m[1]!, m[2]!, m[3]!)) throw new CellError('tanggal tidak terbaca', raw);
      if (m[4] && !(m[4] === '00' && m[5] === '00' && (!m[6] || m[6] === '00')))
        throw new CellError('kolom tanggal berisi jam', raw);
      return `${m[1]}-${m[2]}-${m[3]}`;
    }
    case 'ts':
    case 'tsm': {
      if (v instanceof Date) return v.toISOString();
      if (typeof v === 'number') throw new CellError('angka di kolom waktu', raw);
      const s = String(v).trim();
      if (s === '') return null;
      const m = RE_TS.exec(s);
      if (!m || !validYmd(m[1]!, m[2]!, m[3]!) || +(m[4] ?? 0) > 23 || +(m[5] ?? 0) > 59 || +(m[6] ?? 0) > 59)
        throw new CellError('waktu tidak terbaca', raw);
      return `${m[1]}-${m[2]}-${m[3]} ${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}+07`;
    }
    case 'j': {
      const s = String(v);
      try {
        JSON.parse(s);
      } catch {
        throw new CellError('JSON rusak', raw);
      }
      return s;
    }
  }
}

/** nilai kolom (hasil pg) -> bentuk lama */
export function fromDb(kind: Kind, v: unknown): string | number {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && !(v instanceof Date)) return kind === 'j' ? JSON.stringify(v) : '';
  const p = v as string | number | boolean | Date;
  switch (kind) {
    case 't':
      return p instanceof Date ? stampWib(p) : String(p);
    case 'n':
    case 'i':
      return Number(p);
    case 'd':
      return p instanceof Date ? stampWib(p).substring(0, 10) : String(p).substring(0, 10);
    case 'ts':
      return p instanceof Date ? stampWib(p) : String(p).substring(0, 19);
    case 'tsm':
      return p instanceof Date ? stampWib(p).substring(0, 16) : String(p).substring(0, 16);
    case 'ya':
      return p === true || p === 't' ? 'Ya' : '';
    case 'j':
      return typeof p === 'string' ? p : JSON.stringify(p);
  }
}

/**
 * Bentuk lama yang DIHARAPKAN dari sel sumber setelah normalisasi yang disepakati
 * (E-02 kutip, E-03 kosong, Date -> teks, angka = teks). Dipakai rekonsiliasi:
 * fromDb(toDb(x)) harus sama dengan expectLegacy(x). Selisih lain = temuan.
 */
export function expectLegacy(kind: Kind, raw: Cell): string | number {
  const v = prim(raw);
  if (v === null || v === undefined || v === '') return '';
  switch (kind) {
    case 't':
      return v instanceof Date ? stampWib(v) : unquote(String(v));
    case 'n':
    case 'i':
      return typeof v === 'number' ? v : String(v).trim() === '' ? '' : Number(String(v).trim());
    case 'd':
      return v instanceof Date ? stampWib(v).substring(0, 10) : String(v).trim();
    case 'ts':
      return v instanceof Date ? stampWib(v) : String(v).trim();
    case 'tsm':
      return v instanceof Date ? stampWib(v).substring(0, 16) : String(v).trim();
    case 'ya':
      return String(v) === 'Ya' ? 'Ya' : '';
    case 'j':
      return String(v);
  }
}

/** str_ (Code.gs:1584): bentuk teks yang dipakai kode lama untuk membandingkan */
export function str(v: unknown): string {
  if (v instanceof Date) return stampWib(v);
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- v primitif di titik ini
  return String(v);
}
