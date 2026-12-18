/**
 * Pembantu bersama unggahan massal master KDKMP (Code.gs:1625–2405).
 */
import { readSheet, type LRow } from '../../legacy/book.js';
import { str } from '../../legacy/gas.js';
import { KDKMP, type SheetDef } from '../../legacy/sheets.js';
import type { Ctx } from '../core/ctx.js';
import { idxCtx, rowToIdx, type IdxRow } from '../lokasi/index.service.js';

export type Obj = Record<string, unknown>;
export interface Res {
  baris: number;
  id: string;
  nama: string;
  aksi: string;
  pesan: string;
  warn?: string;
  kode?: string;
  i?: number;
  nw?: Obj;
}

/** g(r, k) lama: nilai sel sebagai teks, di-trim */
export const g = (r: LRow | undefined, k: string) => (r ? str(r[k] ?? '').trim() : '');

/** pembanding kode Agrinas (kdkmp_desa_kecamatan) tanpa Internal ID & tanda baca */
export const ck = (x: unknown) =>
  str(x || '')
    .toLowerCase()
    .replace(/\d{3}\.\d{3}\.\d{3}\.\d{3}/g, '')
    .replace(/[^a-z_]/g, '');

/** readRef_(name, ncol): baris sheet referensi sebagai larik nilai sesuai urutan kolom */
export async function readRef(c: Ctx, def: SheetDef, n: number): Promise<unknown[][]> {
  return (await readSheet(c.db, def)).map((r) => def.cols.slice(0, n).map((col) => r[col.h] ?? ''));
}

export const master = (c: Ctx) => readSheet(c.db, KDKMP);

export function summary(res: { aksi: string }[], extra: Record<string, number> = {}) {
  const sum: Record<string, number> = { total: res.length, tambah: 0, ubah: 0, sama: 0, lewati: 0, error: 0, ...extra };
  res.forEach((r) => (sum[r.aksi.toLowerCase()] = (sum[r.aksi.toLowerCase()] ?? 0) + 1));
  return sum;
}

/** idxRefreshIds_ (Code.gs:311): index terbaru untuk ID tertentu -> {id: baris index} */
export async function idxRefreshIds(c: Ctx, ids: string[]): Promise<Record<string, IdxRow>> {
  c.memo.clear();
  const want = new Set(ids);
  const X = await idxCtx(c);
  const d: Record<string, IdxRow> = {};
  (await readSheet(c.db, KDKMP)).forEach((r) => {
    const id = str(r.ID);
    if (want.has(id)) d[id] = rowToIdx(r, X);
  });
  return d;
}

/** haversine_ (Code.gs:2405), meter */
export function haversine(a: number, b: number, c: number, d: number) {
  const R = 6371000;
  const r = Math.PI / 180;
  const x = Math.sin(((c - a) * r) / 2);
  const y = Math.sin(((d - b) * r) / 2);
  return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
}
