/**
 * Data awal & detail lokasi: getBootstrap_, refData_, getWilJson_, getDesa_, getDetail_,
 * agenLogOf_, cacheKey_, pubUser_, pdpInfo_, cekUlangCfg_ (Code.gs / Auth.gs).
 */
import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { readSheet } from '../../legacy/book.js';
import { kabCode, md5hex, normEmail, str } from '../../legacy/gas.js';
import {
  KDKMP,
  LOG_PENGECEKAN,
  LOG_STATUS_MANAGER,
  RIWAYAT_AGEN,
  WIL_DESA,
  WIL_KAB,
  WIL_KEC,
  WIL_PROV,
} from '../../legacy/sheets.js';
import { FORMS_DATA } from '../../domain/legacy/forms.data.js';
import { agenInfo, agenJson, APP_TITLE_DEFAULT, cfg, lampiranOf } from '../core/data.js';
import { fail, memo, type Ctx, type LUser } from '../core/ctx.js';
import { isAdmin, isAgen, isMgr, mgrIdx, mgrIds, pjsList } from '../core/scope.js';

/** versi kode lama (ditampilkan di Tentang / dicek klien) */
export const VER = '2026-12-08.2';
export const verInfo = () => ({ 'Code.gs': VER, 'Auth.gs': VER, 'Trx.gs': VER, 'Forms.gs': FORMS_DATA.VER_FORMS });

/** cekUlangCfg_ (Code.gs:2414) */
export async function cekUlangCfg(c: Ctx) {
  const e = (await cfg(c, 'CEK_ULANG_EMAIL', 'off')).toLowerCase();
  return {
    hari: Math.min(60, Math.max(1, Math.round(Number(await cfg(c, 'CEK_ULANG_HARI', '7')) || 7))),
    foto: !/^(tidak|no|n|0|false)$/i.test((await cfg(c, 'CEK_ULANG_FOTO', 'Ya')).trim()),
    email: /^(harian|mingguan)$/.test(e) ? e : 'off',
  };
}

/** pdpCfg_ (Auth.gs:905) */
export async function pdpCfg(c: Ctx) {
  return {
    versi: await cfg(c, 'PDP_VERSI', '1'),
    pengendali: await cfg(c, 'PDP_PENGENDALI', 'PT Pertamina Patra Niaga — [isi unit pengelola tracker]'),
    kontak: await cfg(c, 'PDP_KONTAK', '[isi email petugas PDP / tim tracker]'),
    dasar: await cfg(
      c,
      'PDP_DASAR',
      'pelaksanaan program KDKMP berdasarkan hubungan kerja / kemitraan dan kepentingan yang sah pengendali (Pasal 20 ayat (2) UU 27/2022)',
    ),
    lokasi: await cfg(c, 'PDP_LOKASI', 'Google Cloud, region Jakarta (asia-southeast2)'),
    retensiLog: Number(await cfg(c, 'RETENSI_LOG_BULAN', '0')) || 0,
  };
}
/** pdpSudah_ (Auth.gs:915): versi terakhir yang dibaca */
async function pdpSudah(c: Ctx, email: string, versi: string) {
  const r = await sql<{
    versi: number | null;
  }>`SELECT versi FROM pdp_baca WHERE email = ${email} ORDER BY id LIMIT 1`.execute(c.db);
  return r.rows[0] ? String(r.rows[0].versi ?? '') === versi : false;
}
/** pdpInfo_ (Auth.gs:925) */
export async function pdpInfo(c: Ctx, u: LUser) {
  const p = await pdpCfg(c);
  return { ...p, perlu: !(await pdpSudah(c, u.Email, p.versi)) };
}

/** pubUser_ (Auth.gs:482) */
export async function pubUser(c: Ctx, u: LUser) {
  const o: Record<string, unknown> = {
    email: u.Email,
    nama: u.Nama,
    jabatan: u.Jabatan,
    role: u.Role,
    cakupan: u.Cakupan,
    kelola: isAdmin(u),
  };
  if (u.Role === 'SBM' && pjsList(u).length) {
    o.pjs = pjsList(u);
    o.cakupanLabel = u.Cakupan + ' + Pjs ' + (o.pjs as string[]).join(', ');
  }
  if (isAgen(u)) {
    const a = await agenInfo(c, u.Cakupan);
    o.agen = a ? a.nama : '';
    o.cakupanLabel = (a ? a.nama : 'Agen') + ' (SoldTo ' + u.Cakupan + ')';
  }
  if (isMgr(u)) {
    const I = await mgrIdx(c);
    o.cakupanLabel = mgrIds(u.Cakupan)
      .map((id) => (I[id] ? I[id].nama + ' (' + id + ')' : id))
      .join(', ');
    o.kelola = false;
  }
  return o;
}

/** getWilJson_ (Code.gs:362) */
export function wilJson(c: Ctx) {
  return memo(c, 'wil', async () => {
    const rd = async (def: typeof WIL_PROV, n: number) =>
      (await readSheet(c.db, def)).map((r) => def.cols.slice(0, n).map((col) => str(r[col.h]).trim()));
    const o = { prov: await rd(WIL_PROV, 2), kab: await rd(WIL_KAB, 3), kec: await rd(WIL_KEC, 3) };
    o.kab.forEach((r) => (r[0] = kabCode(r[0])));
    o.kec.forEach((r) => (r[1] = kabCode(r[1])));
    return o;
  });
}

/** refData_ (Code.gs:181): wilayah + master agen + versi (MD5 isi) */
export async function refData(c: Ctx) {
  const wil = await wilJson(c);
  const agen = await agenJson(c);
  return { wil, agen, ver: md5hex(JSON.stringify(wil) + '|' + JSON.stringify(agen)) };
}

/** getBootstrap_ (Code.gs:166) + tambahan di api0_ (user, email, pdp) */
export async function bootstrap(c: Ctx, u: LUser, refVer?: unknown) {
  const b: Record<string, unknown> = {
    title: await cfg(c, 'APP_TITLE', APP_TITLE_DEFAULT),
    forms: FORMS_DATA.FORMS,
    order: FORMS_DATA.FORM_ORDER,
    stages: FORMS_DATA.STAGES,
    tindakRules: FORMS_DATA.TINDAK_RULES,
    ver: verInfo(),
    email: u.Email,
    cekUlang: await cekUlangCfg(c),
  };
  const R = await refData(c);
  b.refVer = R.ver;
  if (refVer && str(refVer) === R.ver) b.ref = 'same';
  else {
    b.wil = R.wil;
    b.agen = R.agen;
  }
  b.user = await pubUser(c, u);
  b.email = u.Email;
  b.pdp = await pdpInfo(c, u);
  return b;
}

/** mgrBootstrap_ (Auth.gs:831) */
export async function mgrBootstrap(c: Ctx, u: LUser) {
  return {
    title: await cfg(c, 'APP_TITLE', APP_TITLE_DEFAULT),
    mgr: true,
    pdp: await pdpInfo(c, u),
    user: await pubUser(c, u),
    email: u.Email,
    cekUlang: await cekUlangCfg(c),
    refVer: 'mgr',
    ref: 'same',
    wil: null,
    agen: null,
    ver: verInfo(),
  };
}

/** getDesa_ (Code.gs:418): [[kode, nama, jenis]] */
export async function getDesa(c: Ctx, kodeKec: unknown) {
  const k = str(kodeKec);
  const r = await readSheet(c.db, WIL_DESA, { where: sql`kode_kec = ${k}` });
  return r.map((x) => [str(x.kode), str(x.nama), str(x.jenis)]);
}

/** cacheKey_ (Code.gs:2234): kunci enkripsi cache index di browser */
export function cacheKey(c: Ctx, u: LUser) {
  const sec = c.env.IDX_KEY_SECRET || c.env.AUTH_SALT;
  return createHash('sha256')
    .update(
      sec + '|' + normEmail(u.Email) + '|' + (u.Role || '') + '|' + (u.Cakupan || '') + '|' + (u['Pjs SBM'] || ''),
      'utf8',
    )
    .digest('base64');
}

const RIWAYAT_AGEN_COLS = RIWAYAT_AGEN.cols.map((x) => x.h);

/** agenLogOf_ (Code.gs:2207): riwayat agen satu KDKMP, terbaru dulu, nilai tampilan (teks) */
export async function agenLogOf(c: Ctx, id: string) {
  const r = await readSheet(c.db, RIWAYAT_AGEN, { where: sql`kdkmp_id = ${id}` });
  return r
    .map((x) => {
      const o: Record<string, string> = {};
      RIWAYAT_AGEN_COLS.forEach((k) => (o[k] = str(x[k])));
      return o;
    })
    .reverse();
}

/** getDetail_ (Code.gs:435) */
export async function getDetail(c: Ctx, id: unknown) {
  const sid = str(id);
  const m = await readSheet(c.db, KDKMP, { where: sql`id = ${sid}`, limit: 1 });
  if (!m[0]) fail('ID tidak ditemukan: ' + sid);
  const master: Record<string, string> = {};
  KDKMP.cols.forEach((col) => (master[col.h] = str(m[0]![col.h])));
  const ex = await sql<{
    data: Record<string, unknown>;
  }>`SELECT data FROM arsip_kolom WHERE sheet = 'KDKMP' AND idx = ${m[0]._row}`.execute(c.db);
  if (ex.rows[0]) Object.entries(ex.rows[0].data).forEach(([k, v]) => (master[k] = str(v)));

  const latest: Record<string, unknown> = {};
  const history: { ts: string; form: string; petugas: string }[] = [];
  for (const fid of FORMS_DATA.FORM_ORDER) {
    if (FORMS_DATA.FORMS[fid]!.sheet !== LOG_PENGECEKAN.sheet) continue;
    const hits = await readSheet(c.db, LOG_PENGECEKAN, {
      where: sql`kdkmp_id = ${sid}`,
      headers: ['Timestamp', 'Petugas', 'JSON'],
    });
    hits.forEach((r, k) => {
      history.push({ ts: str(r.Timestamp), form: fid, petugas: str(r.Petugas) });
      if (k === hits.length - 1) {
        try {
          const j = JSON.parse(str(r.JSON)) as Record<string, unknown>;
          j._ts = str(r.Timestamp);
          latest[fid] = j;
        } catch {
          /* JSON rusak: dilewati seperti kode lama */
        }
      }
    });
  }
  const ml = await readSheet(c.db, LOG_STATUS_MANAGER, { where: sql`kdkmp_id = ${sid}` });
  ml.forEach((r) =>
    history.push({
      ts: str(r.Timestamp),
      form: 'mgr',
      petugas:
        'Manager KDKMP: ' +
        str(r.Oleh) +
        ' — ' +
        str(r['Status Baru']) +
        ' (' +
        str(r['Tgl Kondisi']) +
        ')' +
        (str(r.Catatan) ? ' • ' + str(r.Catatan) : ''),
    }),
  );
  history.sort((a, b) => (a.ts < b.ts ? 1 : -1));
  const files = (await lampiranOf(c, sid)).map((r) => ({
    ts: str(r.Timestamp),
    form: str(r.Form),
    field: str(r.Field),
    name: str(r['Nama File']),
    fileId: str(r['File ID']),
    url: str(r.URL),
    mime: str(r.Mime),
  }));
  return { master, latest, history, files: files.reverse(), agenLog: await agenLogOf(c, sid) };
}
