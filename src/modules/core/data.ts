/**
 * Pembaca data bersama (port fungsi umum Code.gs / Auth.gs / Trx.gs). Setiap fungsi
 * mencantumkan padanannya; logika disalin apa adanya, hanya sumber datanya yang berubah
 * dari sheet ke tabel. Hasil di-memo per panggilan seperti variabel *_MEMO_ lama.
 */
import { sql } from 'kysely';
import { appendRow, readSheet, updateRow, type LRow } from '../../legacy/book.js';
import { normEmail, str, tgl10 } from '../../legacy/gas.js';
import { AGEN, AUDIT, CONFIG, LAMPIRAN, SIMELON, TRANSAKSI, TRX_COLS, USERS } from '../../legacy/sheets.js';
import { memo, now, type Ctx, type LUser } from './ctx.js';

export const APP_TITLE_DEFAULT = 'Tracker Pengecekan Lokasi KDKMP';
export const AUTH_COLS = [
  'Email',
  'Nama',
  'Jabatan',
  'Role',
  'Cakupan',
  'Status',
  'Dibuat',
  'Login Terakhir',
  'Diubah Oleh',
  'Pjs SBM',
] as const;
export const AUTH_ROLES = ['Pusat', 'Region', 'SAM', 'SBM', 'Agen', 'Manager'];

/* ---------------- Config ---------------- */

/** cfg_ (Code.gs:1563): nilai Config, atau default bila kosong */
export async function cfg(c: Ctx, key: string, def: string): Promise<string> {
  const all = await memo(c, 'cfg', async () => {
    const r = await readSheet(c.db, CONFIG);
    const o: Record<string, string> = {};
    r.forEach((x) => {
      if (x.Nilai !== '') o[str(x.Kunci)] = str(x.Nilai); // baris terakhir menang (forEach lama)
    });
    return o;
  });
  return key in all ? all[key]! : def;
}

/** cfgSet_ (Code.gs:1574) */
export async function cfgSet(c: Ctx, key: string, val: string, ket: string): Promise<void> {
  const r = await sql`UPDATE config SET nilai = ${String(val)} WHERE kunci = ${key}`.execute(c.db);
  if (!Number(r.numAffectedRows ?? 0))
    await appendRow(c.db, CONFIG, { Kunci: key, Nilai: String(val), Keterangan: ket || '' });
  c.memo.delete('cfg');
}

/** audit_ (Code.gs:1579) */
export async function audit(
  c: Ctx,
  email: string,
  who: string,
  aksi: string,
  id: string,
  detail: string,
): Promise<void> {
  try {
    await appendRow(c.db, AUDIT, { Timestamp: now(c), Email: email, Petugas: who, Aksi: aksi, ID: id, Detail: detail });
  } catch (e) {
    c.log.warn({ err: e }, 'audit gagal'); // kode lama: try { … } catch (e) { } — audit tidak menggagalkan aksi
  }
}

/* ---------------- Users ---------------- */

/** usersMap_ (Auth.gs:462): email normal -> baris Users (nilai str_), baris terakhir */
export function usersMap(c: Ctx): Promise<Record<string, LUser>> {
  return memo(c, 'users', async () => {
    const rows = await readSheet(c.db, USERS);
    const o: Record<string, LUser> = {};
    for (const r of rows) {
      const e = normEmail(r.Email);
      if (!e) continue;
      const u = {} as LUser;
      AUTH_COLS.forEach((k) => ((u as unknown as Record<string, string>)[k] = str(r[k])));
      u.Email = e;
      u._row = r._row;
      o[e] = u;
    }
    return o;
  });
}

/* ---------------- Transaksi ---------------- */

export type TrxRow = Record<(typeof TRX_COLS)[number], string> & { _row: number };

/** trxRead_ (Trx.gs:93): semua PO, nilai str_, baris tanpa PO ID dilewati */
export function trxRead(c: Ctx): Promise<TrxRow[]> {
  return memo(c, 'trx', async () => {
    const rows = await readSheet(c.db, TRANSAKSI);
    return rows
      .filter((r) => r['PO ID'])
      .map((r) => {
        const o = { _row: r._row } as TrxRow;
        TRX_COLS.forEach((k) => ((o as Record<string, string | number>)[k] = str(r[k])));
        return o;
      });
  });
}

/** trxStage_ (Trx.gs:79) */
export function trxStage(o: Record<string, unknown>): number {
  if (o['Status Bayar'] === 'Lunas') return 4;
  if (o['Status Tagih'] === 'Sudah Ditagih') return 3;
  if (o['Status Kirim'] === 'Dikirim Lengkap' || o['Status Kirim'] === 'Dikirim Sebagian') return 2;
  return 1;
}
/** trxAktif_ (Trx.gs:55) */
export const trxAktif = (o: Record<string, unknown>) => o['Batal'] !== 'Ya' && o['Jenis Dok'] !== 'RFQ';

/* ---------------- Referensi ---------------- */

/** getAgenJson_ (Code.gs:385): [[SoldTo, Nama, Kode Kab]] */
export function agenJson(c: Ctx): Promise<[string, string, string][]> {
  return memo(c, 'agenJson', async () => {
    const r = await readSheet(c.db, AGEN, { headers: ['SoldTo', 'Nama Agen', 'Kode Kab'] });
    return r
      .filter((x) => x.SoldTo !== '')
      .map((x) => [str(x.SoldTo).trim(), str(x['Nama Agen']).trim(), str(x['Kode Kab'])] as [string, string, string]);
  });
}

/** agenInfo_ (Auth.gs:352) */
export async function agenInfo(c: Ctx, soldto: unknown): Promise<{ soldto: string; nama: string; kab: string } | null> {
  const so = str(soldto).trim();
  if (!so) return null;
  const rows = await memo(c, 'agenAll', () =>
    readSheet(c.db, AGEN, { headers: ['SoldTo', 'Nama Agen', 'Kode Kab', 'Kab/Kota Kepmendagri'] }),
  );
  const a = rows.find((r) => str(r.SoldTo).trim() === so);
  if (a) return { soldto: so, nama: str(a['Nama Agen']), kab: str(a['Kab/Kota Kepmendagri']) };
  const t = (await trxRead(c)).find((x) => x['Agen SoldTo'] === so);
  return t ? { soldto: so, nama: t['Agen Nama'], kab: '' } : null;
}

/** agenNamaMaster_ (Trx.gs:685): SoldTo -> nama agen di master */
export function agenNamaMaster(c: Ctx): Promise<Record<string, string>> {
  return memo(c, 'agenNamaMaster', async () => {
    const o: Record<string, string> = {};
    (await agenJson(c)).forEach((r) => {
      if (r[0] && r[1]) o[r[0]] = r[1];
    });
    return o;
  });
}

/* ---------------- SIMELON & lampiran (untuk index) ---------------- */

export interface SimelonAll {
  ts: string;
  by: string;
  tgl: string;
  rows: Record<string, [number, number, number, number, number, string, string]>;
}
/** simelonAll_ (Trx.gs:818) */
export function simelonAll(c: Ctx): Promise<SimelonAll> {
  return memo(c, 'simelon', async () => {
    const out: SimelonAll = {
      ts: await cfg(c, 'SIMELON_TS', ''),
      by: await cfg(c, 'SIMELON_BY', ''),
      tgl: await cfg(c, 'SIMELON_TGL', ''),
      rows: {},
    };
    for (const r of await readSheet(c.db, SIMELON)) {
      const id = str(r['ID KDKMP']).trim();
      if (!id) continue;
      out.rows[id] = [
        Number(r['Qty PO']) || 0,
        Number(r['H-1']) || 0,
        Number(r['H-0']) || 0,
        Number(r['H+1']) || 0,
        Number(r['Total Penyaluran']) || 0,
        str(r.SAM),
        str(r.SBM),
      ];
    }
    return out;
  });
}

/** fotoMap_ (Code.gs:291): jumlah foto (bukan PO) per KDKMP + tanggal foto gerai terakhir (cek/mgr) */
export function fotoMap(c: Ctx): Promise<{ n: Record<string, number>; tgl: Record<string, string> }> {
  return memo(c, 'foto', async () => {
    const r = await sql<{ ts: unknown; id: string; form: string | null; mime: string | null }>`
      SELECT timestamp AS ts, kdkmp_id AS id, form, mime FROM files WHERE kdkmp_id IS NOT NULL ORDER BY id`.execute(
      c.db,
    );
    const n: Record<string, number> = {};
    const tg: Record<string, string> = {};
    for (const x of r.rows) {
      if (!x.id || str(x.form) === 'po' || !/^image\//.test(str(x.mime))) continue;
      n[x.id] = (n[x.id] ?? 0) + 1;
      if (/^(cek|mgr)$/.test(str(x.form))) {
        const t = tgl10(x.ts);
        if (t && (!tg[x.id] || t > tg[x.id]!)) tg[x.id] = t;
      }
    }
    return { n, tgl: tg };
  });
}

/** poStMap_ (Code.gs:267): status PO per KDKMP 0..5 */
export function poStMap(c: Ctx): Promise<Record<string, number>> {
  return memo(c, 'poSt', async () => {
    const top = Number(await cfg(c, 'TOP_HARI', '14')) || 14;
    const today = now(c).substring(0, 10);
    const t0 = Date.parse(today + 'T00:00:00');
    const M: Record<string, { due: number; minT: number }> = {};
    const out: Record<string, number> = {};
    for (const o of await trxRead(c)) {
      if (o.Batal === 'Ya' || o['Jenis Dok'] === 'RFQ') continue;
      const id = o['ID KDKMP'];
      const t = Number(o.Tahap) || 1;
      const m = (M[id] ??= { due: 0, minT: 9 });
      if (t === 3 && o['Tgl Tagih']) {
        const d = Math.round((t0 - Date.parse(o['Tgl Tagih'].substring(0, 10) + 'T00:00:00')) / 864e5);
        if (d > top) m.due++;
      }
      if (t < 4) m.minT = Math.min(m.minT, t);
    }
    Object.keys(M).forEach((id) => {
      const m = M[id]!;
      out[id] = m.due ? 4 : m.minT === 9 ? 5 : m.minT;
    });
    return out;
  });
}

/** suplMap_ (Code.gs:283): bit 1 PO tahap ≥ 2, bit 8 SIMELON total > 0 */
export function suplMap(c: Ctx): Promise<Record<string, number>> {
  return memo(c, 'supl', async () => {
    const out: Record<string, number> = {};
    for (const o of await trxRead(c)) {
      if (o.Batal === 'Ya' || o['Jenis Dok'] === 'RFQ') continue;
      if ((Number(o.Tahap) || trxStage(o)) >= 2) out[o['ID KDKMP']] = 1;
    }
    const sa = (await simelonAll(c)).rows;
    Object.keys(sa).forEach((id) => {
      if (sa[id]![4] > 0) out[id] = (out[id] ?? 0) | 8;
    });
    return out;
  });
}

/** baris Lampiran untuk satu KDKMP (urutan sheet) */
export function lampiranOf(c: Ctx, id: string): Promise<LRow[]> {
  return readSheet(c.db, LAMPIRAN, { where: sql`kdkmp_id = ${id}` });
}

/** setUserField_ (Auth.gs) */
export async function setUserField(c: Ctx, email: string, field: string, val: string) {
  const u = (await usersMap(c))[email];
  if (u) await updateRow(c.db, USERS, u._row, { [field]: val });
}
