/**
 * Hak akses & cakupan data (Auth.gs:321–421). Pesan kesalahan sama dengan versi lama.
 */
import { sql } from 'kysely';
import { readSheet } from '../../legacy/book.js';
import { str } from '../../legacy/gas.js';
import { AGEN, KDKMP } from '../../legacy/sheets.js';
import { agenInfo, trxRead } from './data.js';
import { fail, memo, type Ctx, type LUser } from './ctx.js';

export const REGION_ROLES = ['SAM', 'SBM', 'Agen', 'Manager'];

export const isFull = (u: LUser) => u.Role === 'Pusat';
export const isAdmin = (u: LUser | null | undefined) => !!u && (u.Role === 'Pusat' || u.Role === 'Region');
export const isAgen = (u: LUser | null | undefined) => !!u && u.Role === 'Agen';
export const isMgr = (u: LUser | null | undefined) => !!u && u.Role === 'Manager';

export function requirePusat(u: LUser) {
  if (u.Role !== 'Pusat') fail('Hanya pengguna Pusat yang dapat mengelola pengguna.');
}
export function requireAdmin(u: LUser) {
  if (!isAdmin(u)) fail('Hanya pengguna Pusat atau Region yang dapat mengelola pengguna.');
}
export function denyAgen(u: LUser) {
  if (isAgen(u)) fail('Menu ini tidak tersedia untuk akun agen.');
}

/** pjsList_ / sbmSet_ (Auth.gs:458) */
export const pjsList = (u: Pick<LUser, 'Pjs SBM' | 'Cakupan'>) =>
  str(u['Pjs SBM'])
    .split(/\s*[;\n]+\s*/)
    .map((x) => x.trim())
    .filter((x) => x && x !== u.Cakupan);
export function sbmSet(u: LUser): Record<string, 1> {
  const o: Record<string, 1> = { [u.Cakupan]: 1 };
  pjsList(u).forEach((x) => (o[x] = 1));
  return o;
}
/** mgrIds_ (Auth.gs:818) */
export const mgrIds = (cak: unknown) =>
  str(cak)
    .split(/[\s,;]+/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);

/** baris master ringkas (ID, Regional, SAM, SBM, Kode Desa, Nama, Agen SoldTo) — padanan kolom index 0/1/2/6/7/8 */
export interface OrgRow {
  id: string;
  nama: string;
  kode: string;
  reg: string;
  sam: string;
  sbm: string;
  soldto: string;
}
export function orgRows(c: Ctx): Promise<OrgRow[]> {
  return memo(c, 'org', async () => {
    const r = await readSheet(c.db, KDKMP, {
      headers: ['ID', 'Nama Koperasi', 'Kode Desa', 'Regional', 'SAM', 'SBM', 'Agen SoldTo'],
    });
    return r
      .filter((x) => x.ID)
      .map((x) => ({
        id: str(x.ID).trim(),
        nama: str(x['Nama Koperasi']).trim(),
        kode: str(x['Kode Desa']).trim(),
        reg: str(x.Regional).trim(),
        sam: str(x.SAM).trim(),
        sbm: str(x.SBM).trim(),
        soldto: str(x['Agen SoldTo']),
      }));
  });
}

/** regMap_ (Auth.gs:384): SAM/SBM -> Regional */
export function regMap(c: Ctx): Promise<{ sam: Record<string, string>; sbm: Record<string, string> }> {
  return memo(c, 'regMap', async () => {
    const o = { sam: {} as Record<string, string>, sbm: {} as Record<string, string> };
    (await orgRows(c)).forEach((r) => {
      if (r.reg) {
        if (r.sam) o.sam[r.sam] = r.reg;
        if (r.sbm) o.sbm[r.sbm] = r.reg;
      }
    });
    return o;
  });
}
export async function regOf(c: Ctx, sam: string, sbm: string) {
  const m = await regMap(c);
  return m.sbm[sbm] || m.sam[sam] || '';
}

/** mgrIdx_ (Auth.gs:820) ringkas: ID -> {nama, reg} */
export function mgrIdx(c: Ctx): Promise<Record<string, OrgRow>> {
  return memo(c, 'mgrIdx', async () => {
    const o: Record<string, OrgRow> = {};
    (await orgRows(c)).forEach((r) => (o[r.id] = r));
    return o;
  });
}

/** agenKey_ (Auth.gs:351) */
export const agenKey = (s: unknown) =>
  str(s)
    .toUpperCase()
    .replace(/\b(PT|CV)\b/g, '')
    .replace(/[^A-Z0-9]/g, '');

/** trxMine_ (Auth.gs:362) */
export async function trxMine(c: Ctx, u: LUser, o: Record<string, unknown>): Promise<boolean> {
  if (!isAgen(u)) return true;
  if (o['Agen SoldTo']) return str(o['Agen SoldTo']) === String(u.Cakupan);
  const a = await agenInfo(c, u.Cakupan);
  return !!a && agenKey(o['Agen Nama']) === agenKey(a.nama);
}

/** agenIds_ (Auth.gs:367): KDKMP yang dilayani agen (PO miliknya + penugasan di master) */
export function agenIds(c: Ctx, u: LUser): Promise<Record<string, 1>> {
  return memo(c, 'agenIds:' + u.Cakupan, async () => {
    const ids: Record<string, 1> = {};
    for (const o of await trxRead(c)) if (await trxMine(c, u, o)) ids[o['ID KDKMP']] = 1;
    (await orgRows(c)).forEach((r) => {
      if (r.soldto.trim() === String(u.Cakupan)) ids[r.id] = 1;
    });
    return ids;
  });
}

/** inScope_ (Auth.gs:393) */
export async function inScope(c: Ctx, u: LUser, sam: string, sbm: string, id: string): Promise<boolean> {
  if (isFull(u)) return true;
  if (isAgen(u)) return !!id && !!(await agenIds(c, u))[id];
  if (isMgr(u)) return !!id && mgrIds(u.Cakupan).includes(String(id));
  if (u.Role === 'Region') return (await regOf(c, sam, sbm)) === u.Cakupan;
  if (u.Role === 'SAM') return sam === u.Cakupan;
  if (u.Role === 'SBM') return !!sbmSet(u)[sbm];
  return false;
}

/** checkScope_ (Auth.gs:402) — SAM/SBM dibaca dari master tanpa trim, seperti kode lama */
export async function checkScope(c: Ctx, u: LUser, id: unknown): Promise<void> {
  if (isFull(u)) return;
  const r = await sql<{
    sam: string | null;
    sbm: string | null;
  }>`SELECT sam, sbm FROM kdkmp WHERE id = ${str(id)} ORDER BY urut LIMIT 1`.execute(c.db);
  const row = r.rows[0];
  if (!row) fail('ID tidak ditemukan: ' + str(id));
  if (!(await inScope(c, u, str(row.sam), str(row.sbm), str(id)))) fail('KDKMP ini di luar cakupan akun Anda.');
}

/** checkFileScope_ (Auth.gs:414) */
export async function checkFileScope(c: Ctx, u: LUser, fileId: unknown): Promise<void> {
  if (isFull(u)) return;
  const r = await sql<{
    id: string | null;
  }>`SELECT kdkmp_id AS id FROM files WHERE file_id = ${str(fileId)} ORDER BY id LIMIT 1`.execute(c.db);
  if (!r.rows[0]) fail('File tidak terdaftar.');
  await checkScope(c, u, str(r.rows[0].id));
}

/* ---------------- kewenangan mengelola pengguna ---------------- */

/** agenRegMap_ (Auth.gs:328): SoldTo -> {regional: 1} */
export function agenRegMap(c: Ctx): Promise<Record<string, Record<string, 1>>> {
  return memo(c, 'agenReg', async () => {
    const o: Record<string, Record<string, 1>> = {};
    const add = (k: unknown, r: string) => {
      const kk = str(k).trim();
      if (kk && r) (o[kk] ??= {})[r] = 1;
    };
    for (const t of await trxRead(c)) add(t['Agen SoldTo'], await regOf(c, t.SAM, t.SBM));
    const kabReg: Record<string, string> = {};
    (await orgRows(c)).forEach((r) => {
      if (r.reg && r.kode) kabReg[r.kode.substring(0, 5)] = r.reg;
    });
    (await readSheet(c.db, AGEN, { headers: ['SoldTo', 'Nama Agen', 'Kode Kab'] })).forEach((r) =>
      add(r.SoldTo, kabReg[str(r['Kode Kab']).trim()] ?? ''),
    );
    return o;
  });
}

/** userReg_ (Auth.gs:336) */
export async function userReg(c: Ctx, x: Pick<LUser, 'Role' | 'Cakupan'>): Promise<string> {
  if (x.Role === 'Region') return x.Cakupan;
  if (x.Role === 'SAM') return (await regMap(c)).sam[x.Cakupan] || '';
  if (x.Role === 'SBM') return (await regMap(c)).sbm[x.Cakupan] || '';
  if (x.Role === 'Manager') {
    const I = await mgrIdx(c);
    const id0 = mgrIds(x.Cakupan)[0];
    return id0 && I[id0] ? I[id0].reg : '';
  }
  return '';
}

/** manages_ (Auth.gs:344) */
export async function manages(
  c: Ctx,
  by: LUser,
  x: Pick<LUser, 'Role' | 'Cakupan'> | null | undefined,
): Promise<boolean> {
  if (by.Role === 'Pusat') return true;
  if (by.Role !== 'Region' || !x || !REGION_ROLES.includes(x.Role)) return false;
  if (x.Role === 'Agen') return !!((await agenRegMap(c))[String(x.Cakupan)] ?? {})[by.Cakupan];
  return (await userReg(c, x)) === by.Cakupan;
}
/** requireManage_ (Auth.gs:349) */
export async function requireManage(
  c: Ctx,
  by: LUser,
  x: Pick<LUser, 'Role' | 'Cakupan'> | null | undefined,
  what?: string,
) {
  if (!(await manages(c, by, x)))
    fail(
      (what || 'Akun ini') +
        ' di luar kewenangan Anda' +
        (by.Role === 'Region' ? ' (Region hanya mengelola SAM/SBM/Agen di ' + by.Cakupan + ').' : '.'),
    );
}
