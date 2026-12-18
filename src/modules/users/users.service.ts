/**
 * Kelola pengguna: listUsers_, saveUser_, bulkUsers_, normPjs_, deleteUser_, resetPin_, bulkPjs_,
 * mgrCakupan_, mgrKandidat_ (Auth.gs:80, 490–700, 755–900).
 */
import { sql } from 'kysely';
import { appendRow, deleteRow, readSheet, updateRow } from '../../legacy/book.js';
import { normEmail, str } from '../../legacy/gas.js';
import { KDKMP, USERS } from '../../legacy/sheets.js';
import { pinKey } from '../../lib/legacyHash.js';
import { agenInfo, audit, AUTH_COLS, AUTH_ROLES, trxRead, usersMap } from '../core/data.js';
import { fail, forget, now, type Ctx, type LUser } from '../core/ctx.js';
import { agenRegMap, manages, mgrIdx, mgrIds, regMap, REGION_ROLES, requireManage } from '../core/scope.js';
import { currentIndex } from '../lokasi/index.service.js';

type UX = Record<string, string>;
export interface UserList {
  users: (UX & { PIN: string; Kelola?: boolean })[];
  roles: string[];
  reg: string[];
  regCount: Record<string, number>;
  sam: string[];
  sbm: string[];
  samCount: Record<string, number>;
  sbmCount: Record<string, number>;
  agen: [string, string, number][];
  region?: string;
}

const RE_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const key = (x: unknown) =>
  str(x)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const cmp = (a: string, b: string) => a.localeCompare(b);

async function pinSet(c: Ctx): Promise<Set<string>> {
  const r = await sql<{ pin_key: string }>`SELECT pin_key FROM user_pin`.execute(c.db);
  return new Set(r.rows.map((x) => x.pin_key));
}
const usersClear = (c: Ctx) => forget(c, 'users');

/** listUsers_ (Auth.gs:490) */
export async function listUsers(c: Ctx, by: LUser | null): Promise<UserList> {
  const m = await usersMap(c);
  const idx = await currentIndex(c);
  const sams: Record<string, number> = {};
  const sbms: Record<string, number> = {};
  const regs: Record<string, number> = {};
  idx.forEach((r) => {
    const s7 = String(r[7]);
    const s8 = String(r[8]);
    sams[s7] = (sams[s7] || 0) + 1;
    sbms[s8] = (sbms[s8] || 0) + 1;
    if (r[6]) regs[String(r[6])] = (regs[String(r[6])] || 0) + 1;
  });
  const pins = await pinSet(c);
  const salt = c.env.AUTH_SALT;
  const users = Object.keys(m).map((k) => {
    const u = m[k]!;
    const x = {} as UserList['users'][number];
    AUTH_COLS.forEach((col) => (x[col] = u[col]));
    x.PIN = pins.has(pinKey(salt, normEmail(u.Email))) ? 'Ada' : 'Belum';
    return x;
  });
  users.forEach((x) => {
    if (x.Role === 'Region' && !regs[x.Cakupan!]) regs[x.Cakupan!] = 0;
    if (x.Role === 'SAM' && !sams[x.Cakupan!]) sams[x.Cakupan!] = 0;
    if (x.Role === 'SBM' && !sbms[x.Cakupan!]) sbms[x.Cakupan!] = 0;
  });
  users.sort(
    (a, b) =>
      AUTH_ROLES.indexOf(a.Role!) - AUTH_ROLES.indexOf(b.Role!) || cmp(a.Cakupan!, b.Cakupan!) || cmp(a.Nama!, b.Nama!),
  );
  const ag: Record<string, [string, string, number]> = {};
  (await trxRead(c)).forEach((o) => {
    if (o['Agen SoldTo']) {
      const a = (ag[o['Agen SoldTo']] ??= [o['Agen SoldTo'], o['Agen Nama'], 0]);
      a[2]++;
    }
  });
  for (const x of users)
    if (x.Role === 'Agen' && !ag[x.Cakupan!]) {
      const i = await agenInfo(c, x.Cakupan);
      ag[x.Cakupan!] = [x.Cakupan!, i ? i.nama : '(tidak dikenal)', 0];
    }
  const agen = Object.values(ag).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const L: UserList = {
    users,
    roles: AUTH_ROLES,
    reg: Object.keys(regs).sort(),
    regCount: regs,
    sam: Object.keys(sams).sort(),
    sbm: Object.keys(sbms).sort(),
    samCount: sams,
    sbmCount: sbms,
    agen,
  };
  if (by && by.Role === 'Region') {
    const R = by.Cakupan;
    const rm = await regMap(c);
    const ar = await agenRegMap(c);
    const keep: typeof users = [];
    for (const x of users)
      if (normEmail(x.Email) === normEmail(by.Email) || (await manages(c, by, x as unknown as LUser))) keep.push(x);
    L.users = keep;
    L.roles = REGION_ROLES.slice();
    L.reg = [R];
    L.regCount = { [R]: regs[R] || 0 };
    L.sam = L.sam.filter((k) => rm.sam[k] === R);
    L.sbm = L.sbm.filter((k) => rm.sbm[k] === R);
    L.agen = agen.filter((a) => (ar[String(a[0])] || {})[R]);
    L.region = R;
  }
  for (const x of L.users)
    x.Kelola = !!by && normEmail(x.Email) !== normEmail(by.Email) && (await manages(c, by, x as unknown as LUser));
  return L;
}

/** normPjs_ (Auth.gs:652) */
function normPjs(v: unknown, own: string, L: UserList, by: LUser | null): string {
  const K: Record<string, string> = {};
  L.sbm.forEach((x) => (K[key(x)] = x));
  const arr = Array.isArray(v) ? (v as unknown[]) : str(v || '').split(/\s*[;,\n]+\s*/);
  const out: string[] = [];
  const bad: string[] = [];
  arr.forEach((x0) => {
    const x = str(x0 || '').trim();
    if (!x) return;
    const s = K[key(x)];
    if (!s) return void bad.push(x);
    if (s !== own && !out.includes(s)) out.push(s);
  });
  if (bad.length)
    fail(
      'Pjs SBM tidak dikenal' +
        (by && by.Role === 'Region' ? ' / di luar regional ' + by.Cakupan : '') +
        ': ' +
        bad.join(', '),
    );
  return out.join('; ');
}

/** mgrCakupan_ (Auth.gs:822) */
export async function mgrCakupan(c: Ctx, cak: unknown, by: LUser | null): Promise<string> {
  const ids = mgrIds(cak);
  const I = await mgrIdx(c);
  const bad = ids.filter((id) => !I[id]);
  if (!ids.length) fail('Cakupan Manager KDKMP = ID KDKMP (mis. KDK00123); pisahkan dengan koma bila lebih dari satu.');
  if (bad.length) fail('ID KDKMP tidak ditemukan: ' + bad.slice(0, 5).join(', '));
  const uniq: string[] = [];
  ids.forEach((id) => {
    if (!uniq.includes(id)) uniq.push(id);
  });
  if (uniq.length > 20) fail('Satu akun Manager maksimal 20 KDKMP.');
  if (by && by.Role === 'Region') {
    const luar = uniq.filter((id) => I[id]!.reg !== by.Cakupan);
    if (luar.length) fail('KDKMP di luar regional ' + by.Cakupan + ': ' + luar.slice(0, 5).join(', '));
  }
  return uniq.join(', ');
}

/** saveUser_ (Auth.gs:515) */
export async function saveUser(c: Ctx, x0: unknown, origEmail: unknown, by: LUser) {
  const x = { ...((x0 && typeof x0 === 'object' ? x0 : {}) as Record<string, unknown>) };
  const email = normEmail(x.Email);
  const orig = normEmail(origEmail || '');
  if (!RE_EMAIL.test(email)) fail('Format email tidak valid.');
  if (!str(x.Nama || '').trim()) fail('Nama wajib diisi.');
  if (!AUTH_ROLES.includes(x.Role as string)) fail('Role tidak valid.');
  const role = x.Role as string;
  if (by.Role !== 'Pusat') {
    if (orig === normEmail(by.Email)) fail('Akun sendiri hanya dapat diubah oleh Pusat.');
    if (!REGION_ROLES.includes(role)) fail('Region hanya dapat menambah/mengubah pengguna SAM, SBM, atau Agen.');
    const m0 = await usersMap(c);
    if (orig && m0[orig]) await requireManage(c, by, m0[orig], 'Pengguna ' + orig);
    if (email !== orig && m0[email]) fail('Email ' + email + ' sudah terdaftar.');
  }
  const L = await listUsers(c, by);
  let cak = x.Cakupan as string;
  if (role === 'Pusat') cak = 'Semua';
  if (role === 'Region' && !L.reg.includes(cak)) fail('Pilih Regional yang valid.');
  if (role === 'SAM' && !L.sam.includes(cak))
    fail(
      L.region && (await regMap(c)).sam[cak]
        ? 'SAM ' + cak + ' di luar regional ' + L.region + '.'
        : 'Pilih SAM yang valid.',
    );
  if (role === 'SBM' && !L.sbm.includes(cak))
    fail(
      L.region && (await regMap(c)).sbm[cak]
        ? 'SBM ' + cak + ' di luar regional ' + L.region + '.'
        : 'Pilih SBM yang valid.',
    );
  if (role === 'Agen') {
    cak = str(cak || '').replace(/\D/g, '');
    if (!(await agenInfo(c, cak))) fail('SoldTo agen tidak dikenal: ' + (cak || '(kosong)'));
  }
  if (role === 'Manager') cak = await mgrCakupan(c, cak, by);
  if (by.Role !== 'Pusat') await requireManage(c, by, { Role: role, Cakupan: cak }, 'Cakupan ' + role + ' ' + cak);
  const pjs = role === 'SBM' ? normPjs(x['Pjs SBM'], cak, L, by) : '';
  let status = x.Status as string;
  if (!['Aktif', 'Nonaktif'].includes(status)) status = 'Aktif';
  if (orig === normEmail(by.Email) && (status !== 'Aktif' || role !== 'Pusat'))
    fail('Anda tidak dapat menonaktifkan atau menurunkan role akun sendiri.');
  await c.locked(async (t) => {
    usersClear(t);
    const m = await usersMap(t);
    if (email !== orig && m[email]) fail('Email ' + email + ' sudah terdaftar.');
    const vals = {
      Email: email,
      Nama: str(x.Nama).trim(),
      Jabatan: str(x.Jabatan || '').trim(),
      Role: role,
      Cakupan: cak,
      Status: status,
      'Diubah Oleh': by.Email + ' • ' + now(t),
      'Pjs SBM': pjs,
    };
    if (orig && m[orig]) await updateRow(t.db, USERS, m[orig]._row, vals);
    else await appendRow(t.db, USERS, { ...vals, Dibuat: now(t) });
    usersClear(t);
    await audit(
      t,
      by.Email,
      by.Nama,
      orig ? 'UBAH USER' : 'TAMBAH USER',
      '',
      email + ' • ' + role + ' • ' + cak + ' • ' + status + (pjs ? ' • Pjs ' + pjs : ''),
    );
  });
  usersClear(c);
  return listUsers(c, by);
}

interface BulkRes {
  baris: number;
  email: string;
  nama: string;
  aksi: string;
  pesan: string;
  x?: Record<string, string>;
}
const summary = (out: BulkRes[]) => {
  const sum: Record<string, number> = { total: out.length, tambah: 0, ubah: 0, sama: 0, lewati: 0, error: 0 };
  out.forEach((r) => sum[r.aksi.toLowerCase()]!++);
  return sum;
};

/** tulis massal baris Users (bulkUsers_ / bulkPjs_): email ada → ubah, belum → tambah */
async function writeUsers(c: Ctx, ok: BulkRes[], by: LUser, fields: string[]) {
  usersClear(c);
  const m = await usersMap(c);
  const stamp = by.Email + ' • ' + now(c);
  const done: Record<string, number> = {};
  for (const r of ok) {
    const x = r.x!;
    const v: Record<string, string> = { 'Diubah Oleh': stamp };
    fields.forEach((k) => (v[k] = x[k] ?? ''));
    const row = m[x.Email!]?._row ?? done[x.Email!];
    if (row !== undefined) await updateRow(c.db, USERS, row, v);
    else done[x.Email!] = await appendRow(c.db, USERS, { ...v, Dibuat: now(c) });
  }
  usersClear(c);
}

const SAM_ALIAS: Record<string, string> = {
  kepulauanriau: 'kepri',
  bangkabelitung: 'babel',
  kepulauanbangkabelitung: 'babel',
};
const ROLE_MAP: Record<string, string> = {
  pusat: 'Pusat',
  region: 'Region',
  regional: 'Region',
  reg: 'Region',
  sam: 'SAM',
  sbm: 'SBM',
  agen: 'Agen',
  manager: 'Manager',
  'manager kdkmp': 'Manager',
  'manajer kdkmp': 'Manager',
  manajer: 'Manager',
};

/** bulkUsers_ (Auth.gs:560) */
export async function bulkUsers(c: Ctx, rows0: unknown, commit: boolean, by: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 30000) : []) as Record<string, unknown>[];
  if (!rows.length) fail('Tidak ada baris data.');
  const L = await listUsers(c, by);
  const RM = await regMap(c);
  const luar = (kind: 'sam' | 'sbm', v: unknown) => {
    const k = key(str(v || '').replace(/^sam\s*(retail\s*)?/i, ''));
    return Object.keys(RM[kind]).filter((n) => key(n) === k)[0] || '';
  };
  const samK: Record<string, string> = {};
  L.sam.forEach((x) => (samK[key(x)] = x));
  const sbmK: Record<string, string> = {};
  L.sbm.forEach((x) => (sbmK[key(x)] = x));
  const regK: Record<string, string> = {};
  L.reg.forEach((x) => {
    regK[key(x)] = x;
    const mm = /^R\s*(\d+)\s*(.*)$/i.exec(x);
    if (mm) {
      regK['r' + mm[1]] = regK['regional' + mm[1]] = regK['region' + mm[1]] = x;
      if (mm[2]) regK[key(mm[2])] = regK['regional' + key(mm[2])] = x;
    }
  });
  const m = await usersMap(c);
  const seen: Record<string, { baris: number; role: string; cak: string }> = {};
  const out: BulkRes[] = [];
  const ok: BulkRes[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] ?? {};
    const res: BulkRes = {
      baris: (r._baris as number) || i + 2,
      email: normEmail(r.Email),
      nama: str(r.Nama || '').trim(),
      aksi: '',
      pesan: '',
    };
    const role =
      ROLE_MAP[
        str(r.Role || '')
          .trim()
          .toLowerCase()
          .replace(/\s+/g, ' ')
      ] || '';
    const jab = str(r.Jabatan || '').trim();
    let cak = str(r.Cakupan || '').trim();
    const st = /^non|tidak|off|0/i.test(str(r.Status || '')) ? 'Nonaktif' : 'Aktif';
    if (!res.email || /vacant|kosong/i.test(res.email + ' ' + res.nama)) {
      res.aksi = 'Lewati';
      res.pesan = res.email
        ? 'Baris vacant'
        : 'Email belum diisi' + (r.Role && /agen/i.test(str(r.Role)) ? ' (agen ' + str(r.Cakupan || '') + ')' : '');
      out.push(res);
      continue;
    }
    let err = '';
    if (!RE_EMAIL.test(res.email)) err = 'Format email tidak valid';
    else if (!res.nama) err = 'Nama kosong';
    else if (!role) err = 'Role harus Pusat / Region / SAM / SBM / Agen / Manager';
    if (!err) {
      if (role === 'Pusat') cak = 'Semua';
      else if (role === 'Manager') {
        try {
          cak = await mgrCakupan(c, cak, by);
        } catch (e) {
          err = (e as Error).message;
        }
      } else if (role === 'Agen') {
        const sold = str(cak || '').replace(/\D/g, '');
        if (!(await agenInfo(c, sold))) err = 'SoldTo agen tidak dikenal: ' + str(r.Cakupan || '(kosong)');
        else cak = sold;
      } else if (role === 'Region') {
        const r0 = key((cak || jab).replace(/^(regional|region)\s+(?=[a-z])/i, ''));
        cak = regK[r0] || regK['regional' + r0] || '';
        if (!cak)
          err =
            'Regional tidak dikenal: ' + str(r.Cakupan || jab || '(kosong)') + ' (pilihan: ' + L.reg.join(', ') + ')';
      } else if (role === 'SAM') {
        const c0 = key((cak || jab).replace(/^sam\s*retail\s*/i, '').replace(/^sam\s*/i, ''));
        cak = samK[SAM_ALIAS[c0] || c0] || '';
        if (!cak)
          err =
            by.Role === 'Region' && luar('sam', r.Cakupan || jab)
              ? 'SAM ' + luar('sam', r.Cakupan || jab) + ' di luar regional ' + by.Cakupan
              : 'SAM tidak dikenal: ' + str(r.Cakupan || jab || '(kosong)');
      } else {
        cak = sbmK[key(cak || jab)] || '';
        if (!cak)
          err =
            by.Role === 'Region' && luar('sbm', r.Cakupan || jab)
              ? 'SBM ' + luar('sbm', r.Cakupan || jab) + ' di luar regional ' + by.Cakupan
              : 'SBM tidak dikenal: ' +
                str(r.Cakupan || jab || '(kosong)') +
                ' (belum ada di data KDKMP maupun pengguna)';
      }
    }
    if (!err && res.email === normEmail(by.Email) && (role !== by.Role || st !== 'Aktif'))
      err = 'Tidak boleh menurunkan role / menonaktifkan akun sendiri';
    if (!err && by.Role !== 'Pusat') {
      if (res.email === normEmail(by.Email)) err = 'Akun sendiri hanya dapat diubah oleh Pusat';
      else if (!REGION_ROLES.includes(role)) err = 'Region hanya dapat mengelola role SAM / SBM / Agen';
      else if (m[res.email] && !(await manages(c, by, m[res.email])))
        err =
          'Email sudah terdaftar di luar kewenangan Anda (' + m[res.email]!.Role + ' ' + m[res.email]!.Cakupan + ')';
      else if (!(await manages(c, by, { Role: role, Cakupan: cak })))
        err = role + ' ' + cak + ' di luar regional ' + by.Cakupan;
    }
    if (!err && seen[res.email]) {
      const sv = seen[res.email]!;
      if (sv.role === role && sv.cak === cak) {
        res.aksi = 'Lewati';
        res.pesan = 'Duplikat baris ' + sv.baris;
        out.push(res);
        continue;
      }
      err = 'Email ganda dengan role/cakupan berbeda (baris ' + sv.baris + ': ' + sv.role + ' ' + sv.cak + ')';
    }
    if (!err) seen[res.email] = { baris: res.baris, role, cak };
    if (err) {
      res.aksi = 'Error';
      res.pesan = err;
      out.push(res);
      continue;
    }
    const cur = m[res.email] as unknown as Record<string, string> | undefined;
    const x: Record<string, string> = {
      Email: res.email,
      Nama: res.nama,
      Jabatan: jab,
      Role: role,
      Cakupan: cak,
      Status: st,
    };
    if (role === 'SBM') {
      if (r['Pjs SBM'] !== undefined) {
        try {
          x['Pjs SBM'] = normPjs(r['Pjs SBM'], cak, L, by);
        } catch (e) {
          res.aksi = 'Error';
          res.pesan = (e as Error).message;
          out.push(res);
          continue;
        }
      } else x['Pjs SBM'] = cur ? str(cur['Pjs SBM'] || '') : '';
    } else x['Pjs SBM'] = '';
    if (!cur) {
      res.aksi = 'Tambah';
      res.pesan = role + ' • ' + cak;
    } else {
      const beda = ['Nama', 'Jabatan', 'Role', 'Cakupan', 'Status', 'Pjs SBM'].filter(
        (k) => str(cur[k] || '') !== str(x[k] || ''),
      );
      if (!beda.length) {
        res.aksi = 'Sama';
        res.pesan = 'Tidak ada perubahan';
      } else {
        res.aksi = 'Ubah';
        res.pesan = beda.map((k) => k + ': ' + (cur[k] || '-') + ' → ' + x[k]).join(' • ');
      }
    }
    res.x = x;
    out.push(res);
    if (res.aksi === 'Tambah' || res.aksi === 'Ubah') ok.push(res);
  }
  const sum = summary(out);
  if (commit && ok.length)
    await c.locked(async (t) => {
      await writeUsers(t, ok, by, ['Email', 'Nama', 'Jabatan', 'Role', 'Cakupan', 'Status', 'Pjs SBM']);
      await audit(t, by.Email, by.Nama, 'UNGGAH USER MASSAL', '', sum.tambah + ' tambah, ' + sum.ubah + ' ubah');
    });
  usersClear(c);
  out.forEach((r) => delete r.x);
  return { commit, summary: sum, rows: out, list: commit ? await listUsers(c, by) : null };
}

/** bulkPjs_ (Auth.gs:755) */
export async function bulkPjs(c: Ctx, rows0: unknown, commit: boolean, by: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 2000) : []) as Record<string, unknown>[];
  if (!rows.length) fail('Tidak ada baris data.');
  const L = await listUsers(c, by);
  const m = await usersMap(c);
  const K: Record<string, string> = {};
  L.sbm.forEach((x) => (K[key(x)] = x));
  const G: Record<string, { baris: number; nama: string; sbm: string[] }> = {};
  const order: string[] = [];
  const out: BulkRes[] = [];
  rows.forEach((r0, i) => {
    const r = r0 ?? {};
    const e = normEmail(r.Email);
    const sb = K[key(r['Jabatan Pjs'])];
    const res: BulkRes = {
      baris: (r._baris as number) || i + 2,
      email: e,
      nama: str(r.Nama || '').trim(),
      aksi: '',
      pesan: '',
    };
    if (!e) return;
    if (!RE_EMAIL.test(e)) return void out.push({ ...res, aksi: 'Error', pesan: 'Format email tidak valid' });
    if (!sb)
      return void out.push({
        ...res,
        aksi: 'Error',
        pesan:
          'SBM tidak dikenal' +
          (by.Role === 'Region' ? ' / di luar regional ' + by.Cakupan : '') +
          ': ' +
          str(r['Jabatan Pjs'] || '(kosong)'),
      });
    if (!G[e]) {
      G[e] = { baris: res.baris, nama: res.nama, sbm: [] };
      order.push(e);
    }
    if (!G[e].sbm.includes(sb)) G[e].sbm.push(sb);
  });
  const ok: BulkRes[] = [];
  for (const e of order) {
    const g = G[e]!;
    const cur = m[e];
    const res: BulkRes = { baris: g.baris, email: e, nama: g.nama || (cur && cur.Nama) || '', aksi: '', pesan: '' };
    let x: Record<string, string>;
    if (cur) {
      if (cur.Role !== 'SBM') {
        out.push({ ...res, aksi: 'Error', pesan: 'Akun ini ber-role ' + cur.Role + ' (Pjs hanya untuk user SBM)' });
        continue;
      }
      if (!(await manages(c, by, cur))) {
        out.push({ ...res, aksi: 'Error', pesan: 'Pengguna di luar kewenangan Anda' });
        continue;
      }
      x = {
        Email: e,
        Nama: cur.Nama,
        Jabatan: cur.Jabatan,
        Role: 'SBM',
        Cakupan: cur.Cakupan,
        Status: cur.Status,
        'Pjs SBM': g.sbm.filter((s) => s !== cur.Cakupan).join('; '),
      };
      if (str(cur['Pjs SBM'] || '') === x['Pjs SBM']) {
        out.push({ ...res, aksi: 'Sama', pesan: 'Pjs sudah sesuai: ' + (x['Pjs SBM'] || '-') });
        continue;
      }
      res.aksi = 'Ubah';
      res.pesan =
        cur.Cakupan +
        ' + Pjs ' +
        (x['Pjs SBM'] || '-') +
        (cur['Pjs SBM'] ? ' (sebelumnya: ' + cur['Pjs SBM'] + ')' : '');
    } else {
      if (!res.nama) {
        out.push({ ...res, aksi: 'Error', pesan: 'Nama kosong (email belum terdaftar)' });
        continue;
      }
      x = {
        Email: e,
        Nama: res.nama,
        Jabatan: 'Pjs ' + g.sbm[0],
        Role: 'SBM',
        Cakupan: g.sbm[0]!,
        Status: 'Aktif',
        'Pjs SBM': g.sbm.slice(1).join('; '),
      };
      if (!(await manages(c, by, x as unknown as LUser))) {
        out.push({ ...res, aksi: 'Error', pesan: 'SBM di luar kewenangan Anda' });
        continue;
      }
      res.aksi = 'Tambah';
      res.pesan = 'User SBM baru • ' + x.Cakupan + (x['Pjs SBM'] ? ' + Pjs ' + x['Pjs SBM'] : '');
    }
    res.x = x;
    out.push(res);
    ok.push(res);
  }
  out.sort((a, b) => a.baris - b.baris);
  const sum = summary(out);
  if (commit && ok.length)
    await c.locked(async (t) => {
      await writeUsers(t, ok, by, ['Email', 'Nama', 'Jabatan', 'Role', 'Cakupan', 'Status', 'Pjs SBM']);
      await audit(t, by.Email, by.Nama, 'UNGGAH PJS SBM', '', sum.tambah + ' tambah, ' + sum.ubah + ' ubah');
    });
  usersClear(c);
  out.forEach((r) => delete r.x);
  return { commit, summary: sum, rows: out, list: commit ? await listUsers(c, by) : null };
}

/** deleteUser_ (Auth.gs:663) */
export async function deleteUser(c: Ctx, email0: unknown, by: LUser) {
  const email = normEmail(email0);
  if (email === normEmail(by.Email)) fail('Anda tidak dapat menghapus akun sendiri.');
  await c.locked(async (t) => {
    usersClear(t);
    const u = (await usersMap(t))[email];
    if (!u) fail('Pengguna tidak ditemukan.');
    await requireManage(t, by, u, 'Pengguna ' + email);
    await deleteRow(t.db, USERS, u._row);
    await sql`DELETE FROM user_pin WHERE pin_key = ${pinKey(t.env.AUTH_SALT, email)}`.execute(t.db);
    usersClear(t);
    await audit(t, by.Email, by.Nama, 'HAPUS USER', '', email);
  });
  usersClear(c);
  return listUsers(c, by);
}

/** resetPin_ (Auth.gs:80) */
export async function resetPin(c: Ctx, email0: unknown, by: LUser) {
  const email = normEmail(email0);
  const t = (await usersMap(c))[email];
  if (!t) fail('Pengguna tidak ditemukan.');
  await requireManage(c, by, t, 'Pengguna ' + email);
  await sql`DELETE FROM user_pin WHERE pin_key = ${pinKey(c.env.AUTH_SALT, email)}`.execute(c.db);
  await audit(c, by.Email, by.Nama, 'RESET PIN', '', email);
  return listUsers(c, by);
}

/** mgrKandidat_ (Auth.gs:884) */
export async function mgrKandidat(c: Ctx, by: LUser) {
  const rows = await readSheet(c.db, KDKMP, {
    headers: ['ID', 'Nama Koperasi', 'Nama Manajer', 'Email', 'No HP', 'Operasional Status'],
  });
  const I = by.Role === 'Region' ? await mgrIdx(c) : null;
  const out: string[][] = [];
  for (const r of rows) {
    const k = str(r.ID || '').trim();
    if (!k) continue;
    if (I && (!I[k] || I[k].reg !== by.Cakupan)) continue;
    out.push([
      k,
      str(r['Nama Koperasi']),
      str(r['Nama Manajer']).trim(),
      normEmail(r.Email),
      str(r['No HP']).trim(),
      str(r['Operasional Status']).trim(),
    ]);
  }
  const U = await usersMap(c);
  const akun: Record<string, [string, string, string]> = {};
  Object.keys(U).forEach((e) => (akun[e] = [U[e]!.Role, U[e]!.Cakupan, U[e]!.Status]));
  return { rows: out, akun };
}
