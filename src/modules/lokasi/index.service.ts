/**
 * Index ringkas semua KDKMP (rowToIdx_, buildIndexJson_, scopedIndex_ — Code.gs:228–345,
 * Auth.gs:421). Layout baris index persis lama (28 kolom).
 *
 * Cache: index dibuild ulang hanya jika versi data (tabel data_versi, dinaikkan trigger
 * pada kdkmp/po/files/simelon/config) atau tanggal berubah. Pengganti CacheService
 * IDX/IDX_VER/IDX_DELTA; aman untuk banyak instance. `delta` selalu kosong karena setiap
 * respons sudah memuat data terbaru.
 */
import { sql } from 'kysely';
import { readSheet, type LRow } from '../../legacy/book.js';
import { str, tgl10 } from '../../legacy/gas.js';
import { KDKMP } from '../../legacy/sheets.js';
import { fotoMap, poStMap, suplMap } from '../core/data.js';
import { now, type Ctx, type LUser } from '../core/ctx.js';
import { agenIds, isAgen, isFull, sbmSet } from '../core/scope.js';

/*  Layout baris index:
 *  0 id, 1 nama, 2 kodeDesa, 3 namaDesa, 4 lat, 5 lng, 6 regional, 7 sam, 8 sbm,
 *  9 sv (0 belum,1 selesai-data awal,2 layak,3 layak bersyarat,4 tidak layak),
 *  10 op (0 belum dicek,1 operasional,2 belum,3 tutup sementara,4 tidak ditemukan),
 *  11 ag (0 belum,1 ditugaskan,2 siap kirim,3 sudah kirim perdana),
 *  12 ol (0 belum dicek,1 belum siap,2 siap,3 operasional),
 *  13 jml lampiran, 14 status wilayah (0 sesuai,1 dikoreksi,2 perlu verifikasi),
 *  15 update terakhir, 16 nama agen, 17 wilayah teks (untuk baris tanpa kode),
 *  18 status koordinat (0 ok, 1 perlu cek, 2 kosong, 3 GPS survey), 19 agen perlu dicek (1),
 *  20 kode pos, 21 DDMS (0/1/2), 22 No Registrasi DDMS, 23 prioritas (0..3), 24 status PO (0..5),
 *  25 jml foto survey, 26 tgl cek terakhir, 27 bit sudah disuplai/beroperasi */
export type IdxRow = (string | number | null)[];

/** kolom master yang dibaca index */
export const IDX_HEADERS = [
  'ID',
  'Nama Koperasi',
  'Kode Desa',
  'Desa/Kel',
  'Latitude',
  'Longitude',
  'Lat Survey',
  'Lng Survey',
  'Regional',
  'SAM',
  'SBM',
  'Survey Hasil',
  'Survey Status',
  'Status Outlet Survey (sumber)',
  'Operasional Status',
  'Gerai Operasi (sumber)',
  'Agen Status',
  'Agen Penyalur (sumber)',
  'Agen SoldTo',
  'Agen Nama',
  'Outlet Status',
  'Outlet LPG Operasi (sumber)',
  'Status Wilayah',
  'Jml Lampiran',
  'Update Terakhir',
  'Provinsi',
  'Kab/Kota',
  'Kecamatan',
  'Status Koordinat',
  'Agen Cocok Master',
  'Kode Pos',
  'DDMS Status',
  'DDMS No Registrasi',
  'Prioritas 2026',
  'Status Prioritas',
  'Cek Status Tgl',
  'Operasional Tgl',
  'Survey Tgl',
  'Stok MAP Tgl',
] as const;

/** cekTgl_ (Code.gs:347) */
export const cekTgl = (st: string, foto: string) => (!foto ? st : !st || st === '-' || foto > st ? foto : st);

export interface IdxCtx {
  ps: Record<string, number>;
  foto: Record<string, number>;
  fotoTgl: Record<string, string>;
  supl: Record<string, number>;
}

/** rowToIdx_ (Code.gs:324) — disalin baris per baris */
export function rowToIdx(r: Record<string, unknown>, X: IdxCtx): IdxRow {
  const g = (k: string) => {
    const x = r[k];
    return x === null || x === undefined ? '' : x;
  };
  const s = (k: string) => str(g(k)).trim();
  const lat = parseFloat(s('Lat Survey')) || parseFloat(s('Latitude')) || null;
  const lng = parseFloat(s('Lng Survey')) || parseFloat(s('Longitude')) || null;
  const hasil = s('Survey Hasil');
  let sv = 0;
  if (hasil === 'Layak') sv = 2;
  else if (hasil === 'Layak Bersyarat') sv = 3;
  else if (hasil === 'Tidak Layak') sv = 4;
  else if (s('Survey Status') === 'Selesai' || /selesai/i.test(s('Status Outlet Survey (sumber)'))) sv = 1;
  const ops = s('Operasional Status');
  let op =
    ({ Operasional: 1, 'Belum Operasional': 2, 'Tutup Sementara': 3, 'Tidak Ditemukan': 4 } as Record<string, number>)[
      ops
    ] || 0;
  if (!op && /operasional/i.test(s('Gerai Operasi (sumber)'))) op = 1;
  let ag =
    ({ Rencana: 1, Ditugaskan: 1, 'Siap Kirim': 2, 'Sudah Kirim Perdana': 3 } as Record<string, number>)[
      s('Agen Status')
    ] || 0;
  if (!ag && (s('Agen Penyalur (sumber)') || s('Agen SoldTo') || s('Agen Nama'))) ag = 1;
  let ol =
    ({ 'Belum Siap': 1, 'Siap Beroperasi': 2, 'Sudah Operasional': 3 } as Record<string, number>)[s('Outlet Status')] ||
    0;
  if (!ol && /operasional/i.test(s('Outlet LPG Operasi (sumber)'))) ol = 3;
  const sw = s('Status Wilayah');
  const wf = /^Sesuai/.test(sw) ? 0 : /^Dikoreksi/.test(sw) ? 1 : 2;
  const kode = s('Kode Desa');
  const id = s('ID');
  return [
    id,
    s('Nama Koperasi'),
    kode,
    s('Desa/Kel'),
    lat === null ? null : Math.round(lat * 1e5) / 1e5,
    lng === null ? null : Math.round(lng * 1e5) / 1e5,
    s('Regional'),
    s('SAM'),
    s('SBM'),
    sv,
    op,
    ag,
    ol,
    Number(g('Jml Lampiran')) || 0,
    wf,
    s('Update Terakhir').substring(0, 10),
    s('Agen Nama'),
    kode ? '' : [s('Provinsi'), s('Kab/Kota'), s('Kecamatan')].join(' | '),
    lat === null ? 2 : s('Lat Survey') ? 3 : /^Perlu/.test(s('Status Koordinat')) ? 1 : 0,
    s('Agen Cocok Master') && !/^Cocok \(kab|^Dipilih/.test(s('Agen Cocok Master')) ? 1 : 0,
    s('Kode Pos'),
    ({ 'Proses pendaftaran': 1, 'Sudah terdaftar': 2 } as Record<string, number>)[s('DDMS Status')] || 0,
    s('DDMS No Registrasi'),
    /^(ya|y|1|true)$/i.test(s('Prioritas 2026'))
      ? /siap ops/i.test(s('Status Prioritas'))
        ? 1
        : /siap fisik/i.test(s('Status Prioritas'))
          ? 2
          : 3
      : 0,
    X.ps[id] || 0,
    X.foto[id] || 0,
    cekTgl(
      s('Cek Status Tgl') ? tgl10(g('Cek Status Tgl')) : tgl10(g('Operasional Tgl')) || tgl10(g('Survey Tgl')), // 08.2: bukan Update Terakhir ('-' = belum pernah dicek ulang)
      X.fotoTgl[id] || '',
    ),
    (X.supl[id] || 0) |
      (ag === 3 ? 2 : 0) |
      (s('Stok MAP Tgl') ? 4 : 0) |
      (ol === 3 || /operasional/i.test(s('Gerai Operasi (sumber)')) ? 16 : 0),
  ];
}

export async function idxCtx(c: Ctx): Promise<IdxCtx> {
  const f = await fotoMap(c);
  return { ps: await poStMap(c), foto: f.n, fotoTgl: f.tgl, supl: await suplMap(c) };
}

/** indeks untuk baris master tertentu (padanan idxRefreshIds_ / pushDelta_) */
export async function idxOf(c: Ctx, rows: LRow[]): Promise<IdxRow[]> {
  const X = await idxCtx(c);
  return rows.map((r) => rowToIdx(r, X));
}

/* -------- cache proses -------- */
let CACHE: { key: string; base: IdxRow[] } | null = null;

async function dataVer(c: Ctx): Promise<string> {
  const r = await sql<{ v: string }>`SELECT v::text AS v FROM data_versi WHERE nama = 'index'`.execute(c.db);
  return r.rows[0]?.v ?? '0';
}

/** buildIndexJson_ (Code.gs:248) dengan cache berbasis versi data */
export async function indexBase(c: Ctx): Promise<{ base: IdxRow[]; ver: string }> {
  const ver = (await dataVer(c)) + '.' + now(c).substring(0, 10).replace(/-/g, '');
  if (CACHE?.key === ver) return { base: CACHE.base, ver };
  const rows = await readSheet(c.db, KDKMP, { headers: IDX_HEADERS });
  const X = await idxCtx(c);
  const base = rows.filter((r) => r.ID).map((r) => rowToIdx(r, X));
  CACHE = { key: ver, base };
  return { base, ver };
}
/** untuk tes */
export const clearIndexCache = () => {
  CACHE = null;
};

/** currentIndex_ (Code.gs:1008) */
export async function currentIndex(c: Ctx): Promise<IdxRow[]> {
  return (await indexBase(c)).base;
}

/** scopedIndex_ (Auth.gs:421): index sesuai cakupan akun; Agen tidak menerima status PO (kolom 24) */
export async function scopedIndex(c: Ctx, u: LUser, clientVer?: unknown) {
  const P = await indexBase(c);
  const same = !!clientVer && str(clientVer) === P.ver;
  const ts = now(c);
  if (isFull(u))
    return same ? { base: [], delta: {}, ts, ver: P.ver, same: 1 } : { base: P.base, delta: {}, ts, ver: P.ver };
  let keep: (r: IdxRow) => boolean;
  if (isAgen(u)) {
    const ids = await agenIds(c, u);
    keep = (r) => !!ids[r[0] as string];
  } else {
    const col = u.Role === 'Region' ? 6 : u.Role === 'SAM' ? 7 : 8;
    const okv: Record<string, 1> = u.Role === 'SBM' ? sbmSet(u) : { [u.Cakupan]: 1 };
    keep = (r) => !!okv[r[col] as string];
  }
  const base = same ? [] : P.base.filter(keep).map((r) => r.slice());
  if (isAgen(u)) base.forEach((r) => (r[24] = 0));
  return { base, delta: {}, ts, ver: P.ver, same: same ? 1 : 0 };
}

/** lpgOn_ / stageOf_ (Code.gs:1022): tahap lokasi dari baris index */
export const lpgOn = (r: IdxRow) => r[12] === 3 || ((Number(r[27]) || 0) & 15) > 0;
export function stageOf(r: IdxRow): number {
  if (lpgOn(r)) return 3;
  if (!(Number(r[9]) > 0)) return 0;
  if (r[10] !== 1) return 1;
  if (r[12] !== 3) return 2;
  return 3;
}
