/** Utilitas PO (Trx.gs:12–131, 490–505, 797–811; Code.gs:2193) */
import { appendRows } from '../../legacy/book.js';
import { str } from '../../legacy/gas.js';
import { RIWAYAT_AGEN } from '../../legacy/sheets.js';
import { now, type Ctx, type LUser } from '../core/ctx.js';
import { agenKey } from '../core/scope.js';

export const TRX = {
  KIRIM: ['Belum Dikirim', 'Dikirim Sebagian', 'Dikirim Lengkap'],
  TAGIH: ['Belum Ditagih', 'Sudah Ditagih'],
  BAYAR: ['Belum Dibayar', 'Dibayar Sebagian', 'Lunas'],
  FILES: {
    f_po: 'Dokumen PO',
    f_serah: 'Foto serah terima',
    f_ba: 'BA Penyerahan Barang',
    f_tagih: 'Dokumen penagihan',
    f_bayar: 'Bukti bayar',
  } as Record<string, string>,
};
export const TRX_LOCK_AGEN = [
  'No PO',
  'Tgl PO',
  'Qty PO',
  'Nilai PO',
  'Jenis Dok',
  'Agen SoldTo',
  'Agen Nama',
  'Tgl Kirim Rencana',
  'Status Bayar',
  'Tgl Bayar',
  'Nilai Bayar',
  'Ref Bayar',
];
export const TRX_NUM = ['Qty PO', 'Nilai PO', 'Qty Kirim', 'Nilai Tagihan', 'Nilai Bayar', 'Qty Tabung Perdana'];
export const TRX_DATE = ['Tgl PO', 'Tgl Kirim Rencana', 'Tgl Kirim', 'Tgl Tagih', 'Tgl Bayar'];
export const TRX_TXT = [
  'Ket Tabung',
  'Agen SoldTo',
  'Agen Nama',
  'No BA Penyerahan',
  'Penerima KDKMP',
  'No Invoice',
  'Ref Bayar',
  'Batch',
  'Kategori',
  'Catatan',
];

export type Obj = Record<string, unknown>;
export interface FileRef {
  fileId: string;
  name: string;
  url: string;
  mime: string;
  ts: string;
  waktu?: string;
}
export interface Kirim {
  tgl: unknown;
  qty: number;
  ba: unknown;
  terima: boolean;
  waktu: unknown;
  penerima: unknown;
  f_serah: FileRef[];
  f_ba: FileRef[];
  n?: number;
}

export function parseLamp(s: unknown): Record<string, FileRef[]> {
  try {
    const o = JSON.parse(str(s) || '{}') as unknown;
    return o && typeof o === 'object' ? (o as Record<string, FileRef[]>) : {};
  } catch {
    return {};
  }
}

/** parseKirim_ (Trx.gs:59) */
export function parseKirim(o: Obj): Kirim[] {
  let a: unknown = [];
  try {
    a = JSON.parse(str(o['Pengiriman']) || '[]');
  } catch {
    a = [];
  }
  if (Array.isArray(a) && a.length) return a as Kirim[];
  if (!o['Status Kirim'] || o['Status Kirim'] === 'Belum Dikirim') return [];
  const L = parseLamp(o['Lampiran']);
  return [
    {
      tgl: o['Tgl Kirim'] || '',
      qty: Number(o['Qty Kirim']) || 0,
      ba: o['No BA Penyerahan'] || '',
      terima: o['Diterima KDKMP'] === 'Ya',
      waktu: o['Waktu Serah Terima'] || '',
      penerima: o['Penerima KDKMP'] || '',
      f_serah: L.f_serah || [],
      f_ba: (L.f_ba || []).concat(L.f_do || []),
    },
  ];
}

/** applyKirim_ (Trx.gs:68) */
export function applyKirim(o: Obj, list: Kirim[]) {
  let q = 0;
  let last: Kirim | null = null;
  let terimaAll = list.length > 0;
  let wk = '';
  let pn: unknown = '';
  list.forEach((k, i) => {
    k.n = i + 1;
    q += Number(k.qty) || 0;
    if (!last || str(k.tgl) >= str(last.tgl)) last = k;
    if (!k.terima) terimaAll = false;
    if (k.terima && str(k.waktu) >= wk) {
      wk = k.waktu as string;
      pn = k.penerima || pn;
    }
  });
  const lk = last as Kirim | null;
  o['Qty Kirim'] = q ? String(q) : '';
  o['Status Kirim'] = !q ? 'Belum Dikirim' : q >= Number(o['Qty PO'] || 0) ? 'Dikirim Lengkap' : 'Dikirim Sebagian';
  o['Tgl Kirim'] = lk ? str(lk.tgl || '') : '';
  o['No BA Penyerahan'] = list
    .map((k) => k.ba)
    .filter(Boolean)
    .join(', ');
  o['Diterima KDKMP'] = q ? (terimaAll ? 'Ya' : 'Belum') : '';
  o['Waktu Serah Terima'] = wk;
  o['Penerima KDKMP'] = pn;
  o['Pengiriman'] = list.length ? JSON.stringify(list) : '';
}

/** tabungPerdana_ (Trx.gs:131) */
export function tabungPerdana(v: unknown) {
  const t = str(v || '')
    .trim()
    .toLowerCase();
  return /^pinjam|dipinjam/.test(t) ? 'Pinjam' : /^beli|milik|dibeli/.test(t) ? 'Beli' : '';
}

/** bulkDate_ (Trx.gs:493) */
export function bulkDate(v: unknown, withTime?: boolean): string | null {
  if (v === '' || v == null) return '';
  const z = (x: number | string) => ('0' + x).slice(-2);
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(str(v))) {
    const n = Number(v);
    if (n < 20000 || n > 80000) return '';
    const d = new Date(Math.round((n - 25569) * 864e5));
    return (
      d.getUTCFullYear() +
      '-' +
      z(d.getUTCMonth() + 1) +
      '-' +
      z(d.getUTCDate()) +
      (withTime && n % 1 ? ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes()) : '')
    );
  }
  const s = str(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return m[1] + '-' + z(m[2]!) + '-' + z(m[3]!) + (withTime && m[4] ? ' ' + z(m[4]) + ':' + m[5] : '');
  m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})(?:\s+(\d{1,2})[:.](\d{2}))?/.exec(s);
  if (m) return m[3] + '-' + z(m[2]!) + '-' + z(m[1]!) + (withTime && m[4] ? ' ' + z(m[4]) + ':' + m[5] : '');
  return null;
}
/** bulkNum_ (Trx.gs:505) */
export function bulkNum(v: unknown): string | null {
  if (v === '' || v == null) return '';
  const n =
    typeof v === 'number'
      ? v
      : Number(
          str(v)
            .replace(/[^\d,.-]/g, '')
            .replace(/\.(?=\d{3}(\D|$))/g, '')
            .replace(',', '.'),
        );
  return isNaN(n) ? null : String(Math.round(n * 100) / 100);
}

/** trxAgenChange_ (Trx.gs:797) */
export function trxAgenChange(
  cur: Obj | null,
  a0: { s: string; n: string } | null,
  o: Obj,
  u: LUser,
  sumber: string,
  ts: string,
): string[] | null {
  if (!cur || !a0) return null;
  const s1 = str(o['Agen SoldTo'] || '').trim();
  const n1 = str(o['Agen Nama'] || '').trim();
  if (!a0.s && !a0.n) return null;
  if (a0.s && s1 === a0.s) return null;
  if (!a0.s && (s1 || agenKey(n1) === agenKey(a0.n))) return null;
  o['Agen Sebelumnya'] = (a0.s ? a0.s + ' - ' : '') + a0.n;
  o['Agen Diubah'] = ts;
  return [
    ts,
    str(o['ID KDKMP']),
    str(o['Nama Koperasi']),
    str(o['SBM']),
    a0.s,
    a0.n,
    s1,
    n1,
    sumber,
    'PO ' + str(o['No PO']),
    u.Nama,
  ];
}

/** logAgen_ (Code.gs:2194) */
export async function logAgen(c: Ctx, rows: (string | null | undefined)[][]) {
  if (!rows.length) return;
  const H = RIWAYAT_AGEN.cols.map((x) => x.h);
  try {
    await appendRows(
      c.db,
      RIWAYAT_AGEN,
      rows.map((r) => Object.fromEntries(H.map((h, i) => [h, r[i] == null ? '' : String(r[i])]))),
    );
  } catch (e) {
    c.log.warn({ err: e }, 'logAgen gagal');
  }
}

export const poIdBaru = (c: Ctx, suffix: string) => {
  const t = now(c); // yyyy-MM-dd HH:mm:ss
  return (
    'PO' +
    t.substring(2, 4) +
    t.substring(5, 7) +
    t.substring(8, 10) +
    t.substring(11, 13) +
    t.substring(14, 16) +
    t.substring(17, 19) +
    suffix
  );
};
