/**
 * Transformasi baris sheet -> baris tabel (aturan E-01..E-10, 06 §5).
 */
import { CellError, str, toDb, unquote, type Cell, type DbVal } from '../legacy/codec.js';
import { LOG_PENGECEKAN, TRANSAKSI, USERS, type SheetDef } from '../legacy/sheets.js';
import { stampWib } from '../lib/time.js';

export type Severity = 'blokir' | 'sel' | 'peringatan';
export interface Reject {
  sheet: string;
  idx: number;
  severity: Severity;
  alasan: string;
  data: unknown;
}

export interface Header {
  /** posisi kolom sheet -> definisi */
  map: Map<number, { c: string; k: import('../legacy/sheets.js').Kind; h: string }>;
  /** kolom sheet yang tidak dikenal: posisi -> header */
  unknown: Map<number, string>;
  /** Log_Pengecekan: kolom datar sesudah 7 kolom dasar */
  flat: Map<number, string>;
  missing: string[];
}

export function readHeader(def: SheetDef, row: Cell[]): Header {
  const byH = new Map(def.cols.map((c) => [c.h, c]));
  const map = new Map<number, { c: string; k: import('../legacy/sheets.js').Kind; h: string }>();
  const unknown = new Map<number, string>();
  const flat = new Map<number, string>();
  const seen = new Set<string>();
  row.forEach((raw, i) => {
    const h = str(raw).trim(); // headers_ (Code.gs:1544) memakai trim
    if (!h) return;
    const d = byH.get(h);
    // kolom lama "No DO" = "No BA Penyerahan" (trxSheet_)
    const d2 = !d && def === TRANSAKSI && h === 'No DO' ? byH.get('No BA Penyerahan') : undefined;
    const use = d ?? d2;
    if (use && !seen.has(use.c)) {
      map.set(i, { c: use.c, k: use.k, h: use.h });
      seen.add(use.c);
    } else if (def === LOG_PENGECEKAN) flat.set(i, h);
    else unknown.set(i, h);
  });
  const missing = def.cols.filter((c) => !seen.has(c.c)).map((c) => c.h);
  return { map, unknown, flat, missing };
}

const isEmpty = (v: Cell) => v === '' || v === null || v === undefined;

/** nilai sel untuk disimpan di jsonb (kolom datar / arsip): Date -> teks WIB */
export function plain(v: Cell): string | number | boolean {
  if (v instanceof Date) return stampWib(v);
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return typeof v === 'string' ? unquote(v) : v;
}

export interface RowOut {
  idx: number;
  values: Record<string, DbVal>;
  /** kolom tidak dikenal yang berisi nilai (arsip_kolom) */
  extra?: Record<string, string | number | boolean>;
}

const PO_ENUM: Record<string, string[]> = {
  status_kirim: ['Belum Dikirim', 'Dikirim Sebagian', 'Dikirim Lengkap'],
  status_tagih: ['Belum Ditagih', 'Sudah Ditagih'],
  status_bayar: ['Belum Dibayar', 'Dibayar Sebagian', 'Lunas'],
  diterima_kdkmp: ['Ya', 'Belum'],
  jenis_dok: ['PO', 'RFQ'],
  tabung_perdana: ['Pinjam', 'Beli'],
};
const ROLES = ['Pusat', 'Region', 'SAM', 'SBM', 'Agen', 'Manager'];

/**
 * Satu baris sheet -> baris tabel. Mengembalikan null jika baris dilewati (kosong / ditolak).
 * Kesalahan sel tidak menolak baris: kolomnya NULL dan dicatat (severity 'sel').
 */
export function transformRow(def: SheetDef, hdr: Header, idx: number, row: Cell[], rejects: Reject[]): RowOut | null {
  if (row.every(isEmpty)) return null;
  const values: Record<string, DbVal> = {};
  for (const [i, m] of hdr.map) {
    try {
      values[m.c] = toDb(m.k, row[i]);
    } catch (e) {
      if (!(e instanceof CellError)) throw e;
      values[m.c] = null;
      rejects.push({
        sheet: def.sheet,
        idx,
        severity: 'sel',
        alasan: `${m.h}: ${e.reason}`,
        data: { kolom: m.h, nilai: plain(row[i]) },
      });
    }
  }
  for (const c of def.cols) if (c.k === 'ya' && values[c.c] === undefined) values[c.c] = false;
  if (hdr.flat.size) {
    const o: Record<string, string | number | boolean> = {};
    for (const [i, h] of hdr.flat) o[h] = plain(row[i]);
    values.kolom = JSON.stringify(o);
  } else if (def === LOG_PENGECEKAN) values.kolom = '{}';
  let extra: Record<string, string | number | boolean> | undefined;
  for (const [i, h] of hdr.unknown) {
    if (isEmpty(row[i])) continue;
    (extra ??= {})[h] = plain(row[i]);
  }

  // kunci & kolom wajib
  if (def === USERS && typeof values.email === 'string') {
    const n = values.email.trim().toLowerCase(); // normEmail_
    if (n !== values.email)
      rejects.push({
        sheet: def.sheet,
        idx,
        severity: 'peringatan',
        alasan: 'email dinormalisasi (huruf kecil/spasi)',
        data: { asli: values.email, baru: n },
      });
    values.email = n;
  }
  for (const c of def.required ?? []) {
    if (values[c] === null || values[c] === undefined || values[c] === '') {
      // Transaksi tanpa PO ID / Users tanpa email dilewati oleh kode lama (trxRead_, usersMap_)
      const silent = (def === TRANSAKSI && c === 'po_id') || (def === USERS && c === 'email');
      rejects.push({
        sheet: def.sheet,
        idx,
        severity: silent ? 'peringatan' : 'blokir',
        alasan: `kolom wajib kosong: ${c}`,
        data: row.map(plain),
      });
      return null;
    }
  }
  if (def === TRANSAKSI) {
    for (const [c, ok] of Object.entries(PO_ENUM)) {
      const v = values[c];
      if (v !== null && v !== undefined && !ok.includes(String(v))) {
        rejects.push({
          sheet: def.sheet,
          idx,
          severity: 'blokir',
          alasan: `${c} di luar pilihan: ${String(v)}`,
          data: row.map(plain),
        });
        return null;
      }
    }
    const t = Number(values.tahap);
    if (!(t >= 1 && t <= 4)) {
      rejects.push({
        sheet: def.sheet,
        idx,
        severity: 'blokir',
        alasan: `Tahap tidak valid: ${String(values.tahap)}`,
        data: row.map(plain),
      });
      return null;
    }
    if (!(Number(values.qty_po) > 0)) {
      rejects.push({
        sheet: def.sheet,
        idx,
        severity: 'blokir',
        alasan: `Qty PO tidak valid: ${String(values.qty_po)}`,
        data: row.map(plain),
      });
      return null;
    }
  }
  if (def === USERS) {
    if (!ROLES.includes(String(values.role)) || !['Aktif', 'Nonaktif'].includes(String(values.status))) {
      rejects.push({
        sheet: def.sheet,
        idx,
        severity: 'blokir',
        alasan: `Role/Status tidak valid: ${String(values.role)} / ${String(values.status)}`,
        data: row.map(plain),
      });
      return null;
    }
  }
  return { idx, values, ...(extra ? { extra } : {}) };
}

/** kunci gabungan untuk deteksi ganda */
export const keyOf = (def: SheetDef, v: Record<string, DbVal>) =>
  (def.key ?? []).map((k) => String(v[k] ?? '')).join('\u0001');
