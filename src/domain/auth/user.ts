import type { Role } from './rules.js';

/** Bentuk pengguna yang dipakai domain. */
export interface UserRow {
  email: string;
  nama: string | null;
  jabatan: string | null;
  role: Role;
  cakupan: string | null;
  status: 'Aktif' | 'Nonaktif';
  pjs_sbm: string | null;
}

export const isAdmin = (u: Pick<UserRow, 'role'>) => u.role === 'Pusat' || u.role === 'Region';
export const isAgen = (u: Pick<UserRow, 'role'>) => u.role === 'Agen';
export const isMgr = (u: Pick<UserRow, 'role'>) => u.role === 'Manager';

/** pjsList_ (Auth.gs:459) */
export function pjsList(u: Pick<UserRow, 'pjs_sbm' | 'cakupan'>): string[] {
  return String(u.pjs_sbm ?? '')
    .split(/\s*[;\n]+\s*/)
    .map((x) => x.trim())
    .filter((x) => x && x !== u.cakupan);
}

/** mgrIds_ (Auth.gs:818) */
export const mgrIds = (cak: string | null) =>
  String(cak ?? '')
    .split(/[\s,;]+/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);

/** Data pelengkap yang dibaca service dari DB, pubUser tetap. */
export interface PubUserCtx {
  /** agenInfo_(cakupan) untuk role Agen */
  agen?: { nama: string } | null;
  /** nama koperasi per ID untuk role Manager */
  mgrNama?: Record<string, string>;
}

export interface PubUser {
  email: string;
  nama: string | null;
  jabatan: string | null;
  role: Role;
  cakupan: string | null;
  kelola: boolean;
  pjs?: string[];
  agen?: string;
  cakupanLabel?: string;
}

/** pubUser_ (Auth.gs:482) */
export function pubUser(u: UserRow, ctx: PubUserCtx = {}): PubUser {
  const o: PubUser = {
    email: u.email,
    nama: u.nama,
    jabatan: u.jabatan,
    role: u.role,
    cakupan: u.cakupan,
    kelola: isAdmin(u),
  };
  if (u.role === 'SBM') {
    const p = pjsList(u);
    if (p.length) {
      o.pjs = p;
      o.cakupanLabel = `${u.cakupan ?? ''} + Pjs ${p.join(', ')}`;
    }
  }
  if (isAgen(u)) {
    const a = ctx.agen ?? null;
    o.agen = a ? a.nama : '';
    o.cakupanLabel = `${a ? a.nama : 'Agen'} (SoldTo ${u.cakupan ?? ''})`;
  }
  if (isMgr(u)) {
    const nm = ctx.mgrNama ?? {};
    o.cakupanLabel = mgrIds(u.cakupan)
      .map((id) => (nm[id] ? `${nm[id]} (${id})` : id))
      .join(', ');
    o.kelola = false;
  }
  return o;
}
