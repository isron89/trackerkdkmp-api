/**
 * Transaksi PO: getTrx_, stokMapOf_, setStokMap_, bulkStok_, saveTrx_, getDocData_, profilAgen_,
 * saveAgenProfil_, bulkPo_ (Trx.gs) + addAgen_, agenLog_ (Code.gs). Logika disalin apa adanya.
 */
import { randomInt } from 'node:crypto';
import { sql } from 'kysely';
import { appendRow, appendRows, readSheet, updateRow, type LRow } from '../../legacy/book.js';
import { kabCode, str } from '../../legacy/gas.js';
import {
  AGEN,
  KDKMP,
  LAMPIRAN,
  LOG_TRANSAKSI,
  PROFIL_AGEN,
  RIWAYAT_AGEN,
  TRANSAKSI,
  TRX_COLS,
} from '../../legacy/sheets.js';
import { agenInfo, agenNamaMaster, audit, cfg, trxRead, trxStage, type TrxRow } from '../core/data.js';
import { fail, forget, now, type Ctx, type LUser } from '../core/ctx.js';
import { checkScope, inScope, isAgen, isFull, sbmSet, trxMine } from '../core/scope.js';
import { verifyUpload } from '../files/files.service.js';
import { idxOf, stageOf } from '../lokasi/index.service.js';
import { wilJson } from '../lokasi/lokasi.service.js';
import {
  applyKirim,
  bulkDate,
  bulkNum,
  logAgen,
  parseKirim,
  parseLamp,
  poIdBaru,
  tabungPerdana,
  trxAgenChange,
  TRX,
  TRX_DATE,
  TRX_LOCK_AGEN,
  TRX_NUM,
  TRX_TXT,
  type FileRef,
  type Kirim,
  type Obj,
} from './trx.util.js';

const trxClear = (c: Ctx) => forget(c, 'trx', 'poSt', 'supl', 'agenReg');
async function master(c: Ctx, id: string): Promise<LRow | null> {
  const m = await readSheet(c.db, KDKMP, { where: sql`id = ${id}`, limit: 1 });
  return m[0] ?? null;
}

/* ---------------- stok MAP ---------------- */
type StokAll = Record<string, [number, string]>;
function stokAll(c: Ctx): Promise<StokAll> {
  return c.memo.has('stokMap')
    ? Promise.resolve(c.memo.get('stokMap') as StokAll)
    : (async () => {
        const r = await readSheet(c.db, KDKMP, { headers: ['ID', 'Stok MAP', 'Stok MAP Tgl'] });
        const all: StokAll = {};
        r.forEach((x) => {
          if (str(x['Stok MAP']) !== '') all[str(x.ID)] = [Number(x['Stok MAP']) || 0, str(x['Stok MAP Tgl'])];
        });
        c.memo.set('stokMap', all);
        return all;
      })();
}
/** stokMapOf_ (Trx.gs:133) */
export async function stokMapOf(c: Ctx, rows: Obj[]) {
  const all = await stokAll(c);
  const out: StokAll = {};
  new Set(rows.map((o) => str(o['ID KDKMP']))).forEach((id) => {
    if (all[id]) out[id] = all[id];
  });
  return out;
}

/** getTrx_ (Trx.gs:122) */
export async function getTrx(c: Ctx, u: LUser) {
  const rows: Obj[] = [];
  for (const o of await trxRead(c)) {
    const ok = isAgen(u) ? await trxMine(c, u, o) : await inScope(c, u, o.SAM, o.SBM, o['ID KDKMP']);
    if (ok) {
      const x: Obj = { ...o };
      delete x._row;
      rows.push(x);
    }
  }
  return {
    rows,
    stok: await stokMapOf(c, rows),
    harga: Number(await cfg(c, 'HARGA_TABUNG', '0')) || 0,
    top: Number(await cfg(c, 'TOP_HARI', '14')) || 14,
    today: now(c).substring(0, 10),
  };
}

/** bulkStok_ (Trx.gs:157) */
export async function bulkStok(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 30000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const M = await readSheet(c.db, KDKMP, {
    headers: ['ID', 'NIK Koperasi', 'Nama Koperasi', 'SAM', 'SBM', 'Stok MAP', 'Stok MAP Tgl', 'Stok MAP Oleh'],
  });
  const ck = (x: unknown) =>
    str(x || '')
      .toLowerCase()
      .replace(/\d{3}\.\d{3}\.\d{3}\.\d{3}/g, '')
      .replace(/[^a-z_]/g, '');
  const byId: Record<string, number> = {};
  const byKode: Record<string, number[]> = {};
  M.forEach((r, i) => {
    byId[str(r.ID).trim()] = i;
    const k = ck(r['NIK Koperasi']);
    if (k) (byKode[k] ??= []).push(i);
  });
  const res: Obj[] = [];
  const seen: Record<number, number> = {};
  const upd: Record<number, Obj> = {};
  let chg = 0;
  const ts = now(c);
  const t0 = ts.substring(0, 10);
  for (let ri = 0; ri < rows.length; ri++) {
    const r = rows[ri] ?? {};
    const id = str(r['ID KDKMP'] || '').trim();
    const kode = str(r['Kode KDKMP'] || '').trim();
    const o: Obj = { baris: r._baris || ri + 2, id, nama: kode, aksi: '', pesan: '' };
    let x: number | undefined;
    if (!id && !kode) continue;
    if (id) x = byId[id];
    else {
      const cc = byKode[ck(kode)] || [];
      if (cc.length > 1) {
        res.push({ ...o, aksi: 'Error', pesan: 'Kode KDKMP ganda: isi ID KDKMP' });
        continue;
      }
      x = cc[0];
    }
    if (x === undefined) {
      res.push({ ...o, aksi: 'Error', pesan: 'KDKMP tidak ditemukan' });
      continue;
    }
    const mr = M[x]!;
    o.id = str(mr.ID);
    o.nama = str(mr['Nama Koperasi']);
    if (!(await inScope(c, u, str(mr.SAM), str(mr.SBM), o.id as string))) {
      res.push({ ...o, aksi: 'Error', pesan: 'KDKMP di luar cakupan akun Anda' });
      continue;
    }
    if (seen[x]) {
      res.push({ ...o, aksi: 'Lewati', pesan: 'Duplikat baris ' + seen[x] });
      continue;
    }
    seen[x] = o.baris as number;
    const sv = r['Stok In Hand'];
    const sn = sv === '' || sv == null ? NaN : Number(str(sv).replace(/[^\d.-]/g, ''));
    if (!(sn >= 0)) {
      res.push({ ...o, aksi: 'Error', pesan: 'Stok In Hand harus angka ≥ 0' });
      continue;
    }
    const tg = r['Tgl Stok'] ? bulkDate(r['Tgl Stok']) : t0;
    if (tg === null) {
      res.push({ ...o, aksi: 'Error', pesan: 'Tgl Stok tidak dikenal (pakai yyyy-mm-dd atau dd/mm/yyyy)' });
      continue;
    }
    const cur = upd[x] ?? mr;
    const old = str(cur['Stok MAP']);
    const oldT = str(cur['Stok MAP Tgl'] || '');
    if (old !== '' && Number(old) === sn && oldT === tg) {
      res.push({ ...o, aksi: 'Sama', pesan: 'Sudah sesuai' });
      continue;
    }
    o.aksi = old === '' ? 'Tambah' : 'Ubah';
    o.pesan = 'Stok in-hand ' + (old === '' ? '' : old + ' → ') + sn + ' tabung per ' + tg;
    upd[x] = { 'Stok MAP': sn, 'Stok MAP Tgl': tg, 'Stok MAP Oleh': (u.Nama || u.Email) + ' • ' + ts };
    chg++;
    res.push(o);
  }
  const sum: Record<string, number> = { total: res.length, tambah: 0, ubah: 0, sama: 0, lewati: 0, error: 0 };
  res.forEach((r) => sum[str(r.aksi).toLowerCase()]!++);
  if (commit && chg) {
    await c.locked(async (t) => {
      for (const [ix, v] of Object.entries(upd)) await updateRow(t.db, KDKMP, M[Number(ix)]!._row, v);
      await audit(t, u.Email, u.Nama, 'UNGGAH STOK MAP', '', sum.tambah + ' tambah, ' + sum.ubah + ' ubah');
    });
    c.memo.delete('stokMap');
  }
  return {
    commit,
    summary: sum,
    rows: res,
    stok:
      commit && chg
        ? await stokMapOf(
            c,
            res.filter((r) => r.id).map((r) => ({ 'ID KDKMP': r.id })),
          )
        : null,
  };
}

/** setStokMap_ (Trx.gs:149) */
export async function setStokMap(c: Ctx, id: unknown, stok: unknown, tgl: unknown, u: LUser) {
  if (isAgen(u)) fail('Akun agen tidak dapat mengubah stok MAP.');
  await checkScope(c, u, id);
  const r = await bulkStok(c, [{ 'ID KDKMP': id, 'Stok In Hand': stok, 'Tgl Stok': tgl }], true, u);
  const x = r.rows[0] || {};
  if (x.aksi === 'Error') fail(str(x.pesan));
  return { stok: (await stokMapOf(c, [{ 'ID KDKMP': id }]))[str(id)] || null, pesan: x.pesan };
}

/* ---------------- simpan PO ---------------- */

const numOf = (x: Obj, k: string) => {
  const n = Number(str(x[k] == null ? '' : x[k]).replace(/[^\d.-]/g, ''));
  return isNaN(n) ? '' : String(n);
};

function refOf(f: Obj, ts: string): FileRef {
  const ref: FileRef = {
    fileId: f.fileId as string,
    name: str(f.name || '').substring(0, 120),
    url: str(f.url || ''),
    mime: str(f.mime || ''),
    ts,
  };
  const wk = str(f.waktu || '')
    .replace('T', ' ')
    .substring(0, 16);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(wk)) ref.waktu = wk;
  return ref;
}

/** saveTrx_ (Trx.gs:199) */
export async function saveTrx(c: Ctx, x0: unknown, poId: unknown, u: LUser) {
  const x = { ...((x0 && typeof x0 === 'object' ? x0 : {}) as Obj) };
  let o2: Obj = {};
  await c.locked(async (t) => {
    trxClear(t);
    const all = await trxRead(t);
    const cur = poId ? (all.find((o) => o['PO ID'] === poId) ?? null) : null;
    if (poId && !cur) fail('PO tidak ditemukan: ' + str(poId));
    const id = cur ? cur['ID KDKMP'] : str(x['ID KDKMP'] || '');
    if (isAgen(u)) {
      if (!cur) fail('Akun agen tidak dapat membuat PO baru (PO diterbitkan Agrinas).');
      if (!(await trxMine(t, u, cur))) fail('PO ini bukan milik agen Anda.');
      TRX_LOCK_AGEN.forEach((f) => (x[f] = cur[f as keyof TrxRow]));
      x['Batal'] = cur['Batal'] === 'Ya';
      const lk = parseLamp(cur['Lampiran']);
      const xl = (x['Lampiran'] && typeof x['Lampiran'] === 'object' ? x['Lampiran'] : {}) as Obj;
      xl.f_po = lk.f_po || [];
      xl.f_bayar = lk.f_bayar || [];
      x['Lampiran'] = xl;
    } else await checkScope(t, u, id);
    const mv = await master(t, id);
    if (!mv) fail('ID KDKMP tidak ditemukan: ' + id);
    if (!cur) {
      const st = stageOf((await idxOf(t, [mv]))[0]!);
      if (st !== 3) fail('PO hanya untuk KDKMP yang sudah penyaluran LPG 3 kg (tahap 3).');
    }
    const num = (k: string) => numOf(x, k);
    const o: Obj = cur ? { ...cur } : {};
    const agen0 = cur ? { s: str(cur['Agen SoldTo'] || '').trim(), n: str(cur['Agen Nama'] || '').trim() } : null;
    if (!cur) {
      o['PO ID'] = poIdBaru(t, String(randomInt(10, 100)));
      o['ID KDKMP'] = id;
      o['Nama Koperasi'] = str(mv['Nama Koperasi']);
      o['SAM'] = str(mv['SAM']);
      o['SBM'] = str(mv['SBM']);
      o['Kab/Kota'] = str(mv['Kab/Kota']);
      o['Dibuat'] = now(t);
      o['Dibuat Oleh'] = u.Nama;
    }
    // 1. PO
    if (!str(x['No PO'] || '').trim()) fail('No PO wajib diisi.');
    if (!(Number(num('Qty PO')) > 0)) fail('Qty PO harus lebih dari 0.');
    o['No PO'] = str(x['No PO']).trim();
    o['Tgl PO'] = str(x['Tgl PO'] || '');
    o['Qty PO'] = num('Qty PO');
    o['Nilai PO'] = num('Nilai PO');
    const harga = Number(await cfg(t, 'HARGA_TABUNG', '0')) || 0;
    if (!o['Nilai PO'] && harga) o['Nilai PO'] = String(harga * Number(o['Qty PO']));
    o['Agen SoldTo'] = str(x['Agen SoldTo'] || mv['Agen SoldTo'] || '').trim();
    o['Agen Nama'] = str(x['Agen Nama'] || mv['Agen Nama'] || '');
    const AN = await agenNamaMaster(t);
    if (!isAgen(u) && AN[o['Agen SoldTo'] as string]) o['Agen Nama'] = AN[o['Agen SoldTo'] as string];
    const agChg = trxAgenChange(cur, agen0, o, u, 'Form PO', now(t));
    // 2. kirim
    let inK = Array.isArray(x['Pengiriman']) ? (x['Pengiriman'] as Obj[]) : null;
    const xL = (x['Lampiran'] || {}) as Record<string, unknown[]>;
    if (!inK) {
      inK =
        x['Status Kirim'] && x['Status Kirim'] !== 'Belum Dikirim'
          ? [
              {
                tgl: x['Tgl Kirim'],
                qty: Number(num('Qty Kirim')) || (x['Status Kirim'] === 'Dikirim Lengkap' ? Number(o['Qty PO']) : 0),
                ba: x['No BA Penyerahan'] || x['No DO'] || '',
                terima: !!x['Diterima KDKMP'],
                waktu: x['Waktu Serah Terima'],
                penerima: x['Penerima KDKMP'],
                f_serah: xL.f_serah || [],
                f_ba: (xL.f_ba || []).concat(xL.f_do || []),
              },
            ]
          : [];
    }
    const oldK = cur ? parseKirim(cur) : [];
    const knownK: Record<string, FileRef> = {};
    oldK.forEach((k) => (k.f_serah || []).concat(k.f_ba || []).forEach((f) => (knownK[f.fileId] = f)));
    const baruK: [string, FileRef, number][] = [];
    const kirimList: Kirim[] = [];
    const ts0 = now(t);
    for (let i = 0; i < Math.min(inK.length, 30); i++) {
      const k = inK[i] || {};
      const e: Kirim = {
        tgl: /^\d{4}-\d{2}-\d{2}$/.test(str(k.tgl || '')) ? str(k.tgl) : '',
        qty: Number(str(k.qty == null ? '' : k.qty).replace(/[^\d.]/g, '')) || 0,
        ba: str(k.ba || '')
          .trim()
          .substring(0, 80),
        terima: !!k.terima,
        waktu: '',
        penerima: '',
        f_serah: [],
        f_ba: [],
      };
      if (!(e.qty > 0)) fail('Pengiriman #' + (i + 1) + ': qty kirim wajib diisi.');
      if (e.terima) {
        e.waktu = str(k.waktu || '')
          .replace('T', ' ')
          .substring(0, 16);
        e.penerima = str(k.penerima || '').substring(0, 100);
        if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(e.waktu as string))
          fail('Pengiriman #' + (i + 1) + ': waktu serah terima wajib diisi (tanggal & jam).');
      }
      for (const fk of ['f_serah', 'f_ba'] as const)
        for (const f of (Array.isArray(k[fk]) ? (k[fk] as Obj[]) : []).slice(0, 20)) {
          if (!f || typeof f.fileId !== 'string') continue;
          if (knownK[f.fileId]) {
            e[fk].push(knownK[f.fileId]!);
            continue;
          }
          if (!(await verifyUpload(t, f.fileId, id))) fail('Lampiran tidak valid: ' + str(f.name || f.fileId));
          const ref = refOf(f, ts0);
          e[fk].push(ref);
          knownK[f.fileId] = ref;
          baruK.push([fk, ref, i + 1]);
        }
      if (e.terima && !e.f_serah.length)
        fail('Pengiriman #' + (i + 1) + ': foto serah terima wajib diunggah bila produk sudah diterima KDKMP.');
      kirimList.push(e);
    }
    applyKirim(o, kirimList);
    if (Number(o['Qty Kirim'] || 0) > Number(o['Qty PO']))
      fail('Total qty kirim (' + str(o['Qty Kirim']) + ') melebihi Qty PO (' + str(o['Qty PO']) + ').');
    const kirim = o['Status Kirim'] !== 'Belum Dikirim';
    // 3. tagih
    o['Status Tagih'] = kirim && x['Status Tagih'] === 'Sudah Ditagih' ? 'Sudah Ditagih' : 'Belum Ditagih';
    const tagih = o['Status Tagih'] === 'Sudah Ditagih';
    o['Tgl Tagih'] = tagih ? str(x['Tgl Tagih'] || '') : '';
    o['No Invoice'] = tagih ? str(x['No Invoice'] || '') : '';
    o['Nilai Tagihan'] = tagih ? num('Nilai Tagihan') : '';
    // 4. bayar
    o['Status Bayar'] = tagih && TRX.BAYAR.includes(x['Status Bayar'] as string) ? x['Status Bayar'] : 'Belum Dibayar';
    const bayar = o['Status Bayar'] !== 'Belum Dibayar';
    if (x['Tabung Perdana'] !== undefined) o['Tabung Perdana'] = tabungPerdana(x['Tabung Perdana']);
    if (x['Qty Tabung Perdana'] !== undefined)
      o['Qty Tabung Perdana'] = o['Tabung Perdana'] ? num('Qty Tabung Perdana') : '';
    if (x['Ket Tabung'] !== undefined)
      o['Ket Tabung'] = o['Tabung Perdana']
        ? str(x['Ket Tabung'] || '')
            .trim()
            .substring(0, 200)
        : '';
    if (o['Qty Tabung Perdana'] && Number(o['Qty Tabung Perdana']) < 0)
      fail('Jumlah tabung perdana tidak boleh negatif.');
    o['Tgl Bayar'] = bayar ? str(x['Tgl Bayar'] || '') : '';
    o['Nilai Bayar'] = bayar ? num('Nilai Bayar') : '';
    o['Ref Bayar'] = bayar ? str(x['Ref Bayar'] || '') : '';
    if (bayar && Number(o['Nilai Bayar']) > Number(o['Nilai Tagihan'] || 0))
      fail('Nilai bayar melebihi nilai tagihan.');
    // lampiran
    const oldL = parseLamp(cur ? cur['Lampiran'] : '');
    const inL = (x['Lampiran'] && typeof x['Lampiran'] === 'object' ? x['Lampiran'] : {}) as Record<string, unknown>;
    const L: Record<string, FileRef[]> = {};
    const baru: [string, FileRef, number?][] = [];
    const known: Record<string, FileRef> = {};
    Object.keys(oldL).forEach((k) => (oldL[k] || []).forEach((f) => (known[f.fileId] = f)));
    for (const k of Object.keys(TRX.FILES)) {
      if (k === 'f_serah' || k === 'f_ba') {
        L[k] = [];
        kirimList.forEach((e) => e[k].forEach((f) => L[k]!.push(f)));
        if (!L[k].length) delete L[k];
        continue;
      }
      const arr = Array.isArray(inL[k]) ? (inL[k] as Obj[]) : [];
      L[k] = [];
      for (const f of arr.slice(0, 20)) {
        if (!f || typeof f.fileId !== 'string') continue;
        if (known[f.fileId]) {
          L[k].push(known[f.fileId]!);
          continue;
        }
        if (!(await verifyUpload(t, f.fileId, id))) fail('Lampiran tidak valid: ' + str(f.name || f.fileId));
        const ref = refOf(f, ts0);
        L[k].push(ref);
        baru.push([k, ref]);
      }
      if (!L[k].length) delete L[k];
    }
    if (tagih && !(L.f_tagih || []).length) fail('Dokumen penagihan wajib diunggah bila sudah ditagih.');
    o['Lampiran'] = Object.keys(L).length ? JSON.stringify(L) : '';
    o['Batal'] = x['Batal'] ? 'Ya' : '';
    o['Jenis Dok'] = x['Jenis Dok'] === 'RFQ' ? 'RFQ' : 'PO';
    if (!cur) {
      o['Batch'] = '';
      o['Kategori'] = '';
      o['Sumber'] = 'Input aplikasi';
    }
    o['Tgl Kirim Rencana'] = /^\d{4}-\d{2}-\d{2}$/.test(str(x['Tgl Kirim Rencana'] || ''))
      ? str(x['Tgl Kirim Rencana'])
      : cur
        ? cur['Tgl Kirim Rencana']
        : '';
    o['Catatan'] = str(x['Catatan'] || '');
    o['Tahap'] = String(trxStage(o));
    o['Update'] = now(t);
    o['Update Oleh'] = u.Nama;
    const vals: Obj = {};
    TRX_COLS.forEach((k) => (vals[k] = o[k] === undefined ? '' : o[k]));
    if (cur) await updateRow(t.db, TRANSAKSI, cur._row, vals);
    else await appendRow(t.db, TRANSAKSI, vals);
    if (agChg) await logAgen(t, [agChg]);
    const lo: Obj = { ...o };
    delete lo._row;
    await appendRow(t.db, LOG_TRANSAKSI, {
      Timestamp: now(t),
      'PO ID': o['PO ID'],
      'ID KDKMP': id,
      Petugas: u.Nama,
      Email: u.Email,
      Tahap: o['Tahap'],
      JSON: JSON.stringify(lo),
    });
    baruK.forEach((b) => baru.push([b[0], b[1], b[2]]));
    if (baru.length)
      await appendRows(
        t.db,
        LAMPIRAN,
        baru.map((b) => ({
          Timestamp: now(t),
          ID: id,
          Form: 'po',
          Field: TRX.FILES[b[0]]! + (b[2] ? ' #' + b[2] : '') + ' • PO ' + str(o['No PO']),
          'Nama File': b[1].name,
          'File ID': b[1].fileId,
          URL: b[1].url,
          Mime: b[1].mime,
          Petugas: u.Nama,
        })),
      );
    await audit(
      t,
      u.Email,
      u.Nama,
      cur ? 'UBAH PO' : 'TAMBAH PO',
      id,
      str(o['PO ID']) + ' • tahap ' + str(o['Tahap']) + (baru.length ? ' • ' + baru.length + ' lampiran' : ''),
    );
    o2 = {};
    TRX_COLS.forEach((k) => (o2[k] = o[k] === undefined ? '' : str(o[k])));
  });
  trxClear(c);
  if (x.__delta) return { delta: true, row: o2, stok: await stokMapOf(c, [o2]) };
  return getTrx(c, u);
}

/* ---------------- profil agen & dokumen ---------------- */

/** profilAgen_ (Trx.gs:742) */
export async function profilAgen(c: Ctx, soldto0: unknown): Promise<Obj> {
  const soldto = str(soldto0 || '').trim();
  const r = await readSheet(c.db, PROFIL_AGEN);
  let o: Obj | null = null;
  for (const x of r)
    if (str(x.SoldTo).trim() === soldto) {
      o = { _row: x._row };
      PROFIL_AGEN.cols.forEach((col) => (o![col.h] = str(x[col.h])));
      break;
    }
  const info = (await agenInfo(c, soldto)) || { nama: '', kab: '' };
  o = o || { SoldTo: soldto };
  if (!o['Nama Agen']) o['Nama Agen'] = info.nama || '';
  if (!o['Kota'])
    o['Kota'] = str(info.kab || '')
      .replace(/^(Kabupaten|Kota)\s+/i, '')
      .trim();
  return o;
}
/** _row = nomor baris internal (tidak bermakna di luar server) → tidak dikirim ke klien */
const pubProfil = (o: Obj) => {
  const x = { ...o };
  delete x._row;
  return x;
};
const canAgenProfil = (u: LUser, soldto: unknown) => (isAgen(u) ? String(u.Cakupan) === str(soldto) : true);

/** saveAgenProfil_ (Trx.gs:759) */
export async function saveAgenProfil(c: Ctx, soldto0: unknown, x0: unknown, u: LUser) {
  const soldto = str(soldto0 || '').replace(/\D/g, '');
  if (!soldto) fail('SoldTo agen kosong — lengkapi SoldTo di data PO dulu.');
  if (!canAgenProfil(u, soldto)) fail('Akun agen hanya dapat mengubah profil agennya sendiri.');
  if (!isAgen(u) && !(await agenInfo(c, soldto))) fail('SoldTo agen tidak dikenal: ' + soldto);
  const x = (x0 && typeof x0 === 'object' ? x0 : {}) as Obj;
  await c.locked(async (t) => {
    const cur = await profilAgen(t, soldto);
    const vals: Obj = {};
    PROFIL_AGEN.cols.forEach(({ h }) => {
      vals[h] =
        h === 'SoldTo'
          ? soldto
          : h === 'Update'
            ? now(t)
            : h === 'Update Oleh'
              ? u.Nama
              : str(x[h] !== undefined ? x[h] : cur[h] || '')
                  .trim()
                  .substring(0, 300);
    });
    if (cur._row) await updateRow(t.db, PROFIL_AGEN, cur._row as number, vals);
    else await appendRow(t.db, PROFIL_AGEN, vals);
    await audit(t, u.Email, u.Nama, 'PROFIL AGEN', '', soldto);
  });
  return pubProfil(await profilAgen(c, soldto));
}

const DOC_COLS = [
  'ID',
  'Nama Koperasi',
  'NIK Koperasi',
  'Alamat',
  'Provinsi',
  'Kab/Kota',
  'Kecamatan',
  'Desa/Kel',
  'Kode Pos',
  'Nama Manajer',
  'No HP',
  'Email',
  'No KTP Manajer',
  'DDMS No Registrasi',
];

/** getDocData_ (Trx.gs:781) */
export async function getDocData(c: Ctx, poId: unknown, u: LUser) {
  const o0 = (await trxRead(c)).find((t) => t['PO ID'] === poId);
  if (!o0) fail('PO tidak ditemukan.');
  if (isAgen(u) ? !(await trxMine(c, u, o0)) : !(await inScope(c, u, o0.SAM, o0.SBM, o0['ID KDKMP'])))
    fail('PO di luar cakupan akun Anda.');
  const mv = await master(c, o0['ID KDKMP']);
  const k: Obj = {};
  if (mv) DOC_COLS.forEach((col) => (k[col] = str(mv[col])));
  const o: Obj = { ...o0 };
  delete o._row;
  return {
    po: o,
    kirim: parseKirim(o),
    kdkmp: k,
    agen: pubProfil(await profilAgen(c, o['Agen SoldTo'])),
    canEditProfil: canAgenProfil(u, o['Agen SoldTo']),
    harga: Number(await cfg(c, 'HARGA_TABUNG', '0')) || 0,
    today: now(c).substring(0, 10),
  };
}

/** addAgen_ (Code.gs:395) */
export async function addAgen(c: Ctx, x0: unknown, u: LUser) {
  const x = (x0 && typeof x0 === 'object' ? x0 : {}) as Obj;
  const so = str(x.soldto || '').replace(/\s+/g, '');
  const nm = str(x.nama || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  const kab = str(x.kab || '').trim();
  if (!/^\d{4,12}$/.test(so)) fail('SoldTo harus angka 4–12 digit.');
  if (nm.length < 4) fail('Nama agen wajib diisi (mis. PT. NAMA AGEN).');
  const kabRow = (await wilJson(c)).kab.find((r) => r[0] === kab);
  if (!kabRow) fail('Pilih kab/kota agen.');
  await c.locked(async (t) => {
    const v = await readSheet(t.db, AGEN, { headers: ['SoldTo', 'Nama Agen', 'Kode Kab'] });
    for (const r of v)
      if (str(r.SoldTo).trim() === so)
        fail(
          'SoldTo ' +
            so +
            ' sudah terdaftar: ' +
            str(r['Nama Agen']) +
            ' (' +
            kabCode(r['Kode Kab']) +
            '). Pilih dari daftar agen.',
        );
    await appendRow(t.db, AGEN, {
      SoldTo: so,
      'Nama Agen': nm,
      'Kode Kab': kab,
      'Kab/Kota Kepmendagri': kabRow[2],
      'Kab/Kota (sumber)': 'Ditambahkan via aplikasi oleh ' + (u.Nama || u.Email) + ' • ' + now(t),
    });
    await audit(t, u.Email, u.Nama, 'TAMBAH AGEN', so, nm + ' • ' + kabRow[2]!);
  });
  c.memo.clear();
  return [so, nm, kab];
}

/** agenLog_ (Code.gs:2217): seluruh riwayat agen sesuai cakupan */
export async function agenLog(c: Ctx, u: LUser) {
  const cols = RIWAYAT_AGEN.cols.map((x) => x.h);
  const v = await readSheet(c.db, RIWAYAT_AGEN);
  const rows: string[][] = [];
  for (const x of v) {
    const r = cols.map((h) => str(x[h]));
    let ok: boolean;
    if (isFull(u)) ok = true;
    else if (isAgen(u)) ok = r[4] === String(u.Cakupan) || r[6] === String(u.Cakupan);
    else {
      const m = await master(c, r[1]!);
      ok = m
        ? await inScope(c, u, str(m.SAM), str(m.SBM), r[1]!)
        : u.Role === 'SBM'
          ? !!sbmSet(u)[r[3]!]
          : await inScope(c, u, '', r[3]!, r[1]!);
    }
    if (ok) rows.push(r);
  }
  return { cols, rows: rows.reverse() };
}

/* ---------------- unggah PO massal ---------------- */

const agenK = (s: unknown) =>
  str(s)
    .toUpperCase()
    .replace(/\b(PT|CV)\b/g, '')
    .replace(/[^A-Z0-9]/g, '');
const nk = (x: unknown) =>
  str(x || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

interface PoRes {
  baris: number;
  noPo: string;
  id: string;
  nama: string;
  aksi: string;
  pesan: string;
  warn: string;
  o?: Obj;
  cur?: TrxRow | null;
  agenLog?: string[];
  setAgen?: { id: string; s: string; n: string; st: string; cocok: string; baru?: boolean; ganti?: string };
  agenInfo?: string;
}

/** bulkPo_ (Trx.gs:506) */
export async function bulkPo(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 5000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const mv = await readSheet(c.db, KDKMP);
  const g = (r: LRow, k: string) => str(r[k]).trim();
  const ck = (x: unknown) =>
    str(x || '')
      .toLowerCase()
      .replace(/\d{3}\.\d{3}\.\d{3}\.\d{3}/g, '')
      .replace(/[^a-z_]/g, '');
  const byId: Record<string, LRow> = {};
  const byCode: Record<string, LRow[]> = {};
  const byIid: Record<string, LRow> = {};
  mv.forEach((r) => {
    byId[g(r, 'ID')] = r;
    const cc = ck(g(r, 'NIK Koperasi'));
    if (cc) (byCode[cc] ??= []).push(r);
    byIid[g(r, 'Internal ID')] = r;
  });
  const agen: Record<string, [string, string][]> = {};
  (await readSheet(c.db, AGEN, { headers: ['SoldTo', 'Nama Agen', 'Kode Kab'] })).forEach((a) =>
    (agen[agenK(a['Nama Agen'])] ??= []).push([str(a.SoldTo), kabCode(a['Kode Kab'])]),
  );
  const harga = Number(await cfg(c, 'HARGA_TABUNG', '0')) || 0;
  trxClear(c);
  const all = await trxRead(c);
  const byKey: Record<string, TrxRow> = {};
  const byNo: Record<string, TrxRow[]> = {};
  all.forEach((o) => {
    byKey[o['No PO'] + '|' + o['ID KDKMP']] = o;
    (byNo[o['No PO']] ??= []).push(o);
  });
  const AN = await agenNamaMaster(c);
  const out: PoRes[] = [];
  const ok: PoRes[] = [];
  const seen: Record<string, number> = {};
  const ts = now(c);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] ?? {};
    const res: PoRes = {
      baris: (r._baris as number) || i + 2,
      noPo: str(r['No PO'] || '').trim(),
      id: '',
      nama: '',
      aksi: '',
      pesan: '',
      warn: '',
    };
    const no = (e: string) => {
      res.aksi = 'Error';
      res.pesan = e;
      out.push(res);
    };
    if (r['Produk'] && !/3\s*kg/i.test(str(r['Produk']))) {
      out.push({ ...res, aksi: 'Lewati', pesan: 'Bukan LPG 3 kg (' + str(r['Produk']) + ')' });
      continue;
    }
    if (!res.noPo) {
      no('No PO kosong');
      continue;
    }
    let mr: LRow | undefined;
    const idIn = str(r['ID KDKMP'] || '').trim();
    const code = str(r['Kode KDKMP'] || '').trim();
    if (idIn) {
      mr = byId[idIn];
      if (!mr) {
        no('ID KDKMP tidak dikenal: ' + idIn);
        continue;
      }
    } else if (code) {
      const iid = /(\d{3}\.\d{3}\.\d{3}\.\d{3})/.exec(code);
      const cc = byCode[ck(code)] || [];
      if (iid && byIid[iid[1]!]) mr = byIid[iid[1]!];
      else if (cc.length === 1) mr = cc[0];
      else if (cc.length > 1) {
        no('Kode KDKMP ganda (' + cc.map((x) => g(x, 'ID')).join(', ') + '): isi kolom ID KDKMP');
        continue;
      } else {
        const ex = byNo[res.noPo] || [];
        if (ex.length === 1) mr = byId[ex[0]!['ID KDKMP']];
        else {
          no('Kode KDKMP tidak dikenal: ' + code);
          continue;
        }
      }
    } else {
      const ex2 = byNo[res.noPo] || [];
      if (ex2.length === 1) mr = byId[ex2[0]!['ID KDKMP']];
      else {
        no('Isi ID KDKMP atau Kode KDKMP');
        continue;
      }
    }
    if (!mr) {
      no('Isi ID KDKMP atau Kode KDKMP');
      continue;
    }
    const id = g(mr, 'ID');
    res.id = id;
    res.nama = g(mr, 'Nama Koperasi');
    if (!isAgen(u) && !(await inScope(c, u, g(mr, 'SAM'), g(mr, 'SBM'), g(mr, 'ID')))) {
      no('KDKMP di luar cakupan akun Anda');
      continue;
    }
    const k = res.noPo + '|' + id;
    if (seen[k]) {
      no('Baris ganda di file (baris ' + seen[k] + ')');
      continue;
    }
    seen[k] = res.baris;
    const cur = byKey[k] ?? null;
    if (isAgen(u) && (!cur || !(await trxMine(c, u, cur)))) {
      no(cur ? 'PO ini bukan milik agen Anda' : 'Akun agen tidak dapat menambah PO baru');
      continue;
    }
    if (!cur && (byNo[res.noPo] || []).some((o) => o['ID KDKMP'] !== id)) {
      no('No PO ' + res.noPo + ' sudah tercatat untuk KDKMP lain');
      continue;
    }
    const o: Obj = cur
      ? (JSON.parse(JSON.stringify(cur)) as Obj)
      : {
          'PO ID': poIdBaru(c, ('000' + i).slice(-4)),
          'ID KDKMP': id,
          'Nama Koperasi': res.nama,
          SAM: g(mr, 'SAM'),
          SBM: g(mr, 'SBM'),
          'Kab/Kota': g(mr, 'Kab/Kota'),
          'No PO': res.noPo,
          'Jenis Dok': 'PO',
          'Status Kirim': 'Belum Dikirim',
          'Status Tagih': 'Belum Ditagih',
          'Status Bayar': 'Belum Dibayar',
          Dibuat: ts,
          'Dibuat Oleh': u.Nama,
          Sumber: 'Unggah massal',
        };
    const before = JSON.stringify(o);
    let err = '';
    TRX_NUM.forEach((f) => {
      if (r[f] !== '' && r[f] != null) {
        const n = bulkNum(r[f]);
        if (n === null) err = err || f + ' bukan angka';
        else o[f] = n;
      }
    });
    TRX_DATE.forEach((f) => {
      if (r[f] !== '' && r[f] != null) {
        const d = bulkDate(r[f]);
        if (d === null) err = err || f + ' format tanggal tidak dikenal (pakai yyyy-mm-dd atau dd/mm/yyyy)';
        else o[f] = d;
      }
    });
    TRX_TXT.forEach((f) => {
      if (r[f] !== '' && r[f] != null && nk(r[f]) !== nk(o[f])) o[f] = str(r[f]).trim();
    });
    if (r['Waktu Serah Terima']) {
      const w = bulkDate(r['Waktu Serah Terima'], true);
      if (w === null) err = err || 'Waktu Serah Terima tidak dikenal';
      else o['Waktu Serah Terima'] = w;
    }
    if (err) {
      no(err);
      continue;
    }
    const low = (f: string) =>
      str(r[f] || '')
        .trim()
        .toLowerCase();
    const wPre: string[] = [];
    if (low('Jenis Dok')) {
      const jd = /rfq/.test(low('Jenis Dok')) ? 'RFQ' : 'PO';
      if (cur && cur['Jenis Dok'] === 'PO' && jd === 'RFQ')
        wPre.push('file menyebut RFQ, di tracker sudah PO (tidak diubah)');
      else o['Jenis Dok'] = jd;
    }
    if (low('Tabung Perdana')) o['Tabung Perdana'] = tabungPerdana(r['Tabung Perdana']);
    if (low('Batal')) o['Batal'] = /^(ya|y|true|1|batal)$/.test(low('Batal')) ? 'Ya' : '';
    if (low('Status Kirim'))
      o['Status Kirim'] = /lengkap|selesai|full/.test(low('Status Kirim'))
        ? 'Dikirim Lengkap'
        : /sebagian|parsial|partial/.test(low('Status Kirim'))
          ? 'Dikirim Sebagian'
          : 'Belum Dikirim';
    else if (r['Qty Kirim'] !== '' && r['Qty Kirim'] != null)
      o['Status Kirim'] =
        Number(o['Qty Kirim']) >= Number(o['Qty PO'])
          ? 'Dikirim Lengkap'
          : Number(o['Qty Kirim']) > 0
            ? 'Dikirim Sebagian'
            : o['Status Kirim'];
    if (low('Diterima KDKMP'))
      o['Diterima KDKMP'] = /^(ya|y|true|1|sudah|diterima)$/.test(low('Diterima KDKMP')) ? 'Ya' : 'Belum';
    if (low('Status Tagih'))
      o['Status Tagih'] =
        /sudah|ya|ditagih|tagih/.test(low('Status Tagih')) && !/belum/.test(low('Status Tagih'))
          ? 'Sudah Ditagih'
          : 'Belum Ditagih';
    else if (r['Nilai Tagihan'] || r['No Invoice'] || r['Tgl Tagih']) o['Status Tagih'] = 'Sudah Ditagih';
    if (low('Status Bayar'))
      o['Status Bayar'] = /lunas/.test(low('Status Bayar'))
        ? 'Lunas'
        : /sebagian|parsial/.test(low('Status Bayar'))
          ? 'Dibayar Sebagian'
          : 'Belum Dibayar';
    else if (r['Nilai Bayar'] !== '' && r['Nilai Bayar'] != null)
      o['Status Bayar'] = Number(o['Nilai Bayar']) >= Number(o['Nilai Tagihan'] || 0) ? 'Lunas' : 'Dibayar Sebagian';
    if (isAgen(u) && cur) {
      const ign = TRX_LOCK_AGEN.concat(['Batal']).filter((f) => str(o[f] || '') !== str(cur[f as keyof TrxRow] || ''));
      ign.forEach((f) => (o[f] = cur[f as keyof TrxRow]));
      if (ign.length) wPre.push('kolom ' + ign.join(', ') + ' diabaikan (khusus Pusat/Agrinas)');
    }
    if (!(Number(o['Qty PO']) > 0)) {
      no('Qty PO harus lebih dari 0');
      continue;
    }
    if (!o['Nilai PO'] && harga) o['Nilai PO'] = String(harga * Number(o['Qty PO']));
    const kirim = o['Status Kirim'] !== 'Belum Dikirim';
    const tagih = o['Status Tagih'] === 'Sudah Ditagih';
    const bayar = o['Status Bayar'] !== 'Belum Dibayar';
    if (kirim && !(Number(o['Qty Kirim']) > 0))
      o['Qty Kirim'] = o['Status Kirim'] === 'Dikirim Lengkap' ? o['Qty PO'] : '';
    if (kirim && !(Number(o['Qty Kirim']) > 0)) {
      no('Qty Kirim wajib untuk pengiriman sebagian');
      continue;
    }
    if (Number(o['Qty Kirim'] || 0) > Number(o['Qty PO'])) {
      no('Qty Kirim melebihi Qty PO');
      continue;
    }
    if (tagih && !kirim) {
      no('Sudah ditagih tetapi belum dikirim');
      continue;
    }
    if (bayar && !tagih) {
      no('Sudah dibayar tetapi belum ditagih');
      continue;
    }
    if (bayar && Number(o['Nilai Bayar'] || 0) > Number(o['Nilai Tagihan'] || 0)) {
      no('Nilai bayar melebihi nilai tagihan');
      continue;
    }
    if (!kirim)
      [
        'Tgl Kirim',
        'Qty Kirim',
        'No BA Penyerahan',
        'Diterima KDKMP',
        'Waktu Serah Terima',
        'Penerima KDKMP',
        'Pengiriman',
      ].forEach((f) => (o[f] = ''));
    else {
      const kl = cur ? parseKirim(cur) : [];
      const kcols = [
        'Tgl Kirim',
        'Qty Kirim',
        'No BA Penyerahan',
        'Diterima KDKMP',
        'Waktu Serah Terima',
        'Penerima KDKMP',
        'Status Kirim',
      ];
      const ubahK = !!cur && kcols.some((f) => str(o[f] || '') !== str(cur[f as keyof TrxRow] || ''));
      if (kl.length > 1 && ubahK) {
        kcols.forEach((f) => (o[f] = cur[f as keyof TrxRow]));
        wPre.push('PO ini dikirim bertahap (' + kl.length + ' kali): kolom pengiriman diabaikan, ubah lewat form PO');
      } else if (!kl.length || ubahK) {
        const k1 = kl[0] || { f_serah: [], f_ba: [] };
        applyKirim(o, [
          {
            tgl: o['Tgl Kirim'],
            qty: Number(o['Qty Kirim']) || 0,
            ba: o['No BA Penyerahan'],
            terima: o['Diterima KDKMP'] === 'Ya',
            waktu: o['Waktu Serah Terima'],
            penerima: o['Penerima KDKMP'],
            f_serah: k1.f_serah || [],
            f_ba: k1.f_ba || [],
          },
        ]);
      }
    }
    const agNmIn = str(r['Agen Nama'] || '').trim();
    const agSoIn = str(r['Agen SoldTo'] || '').trim();
    if (
      cur &&
      agNmIn &&
      !agSoIn &&
      nk(agNmIn) !== nk(cur['Agen Nama']) &&
      nk(agNmIn) !== nk(AN[str(cur['Agen SoldTo'] || '').trim()] || '')
    )
      o['Agen SoldTo'] = '';
    if (!o['Agen Nama']) o['Agen Nama'] = g(mr, 'Agen Nama');
    if (!o['Agen SoldTo'] && o['Agen Nama']) {
      const c2 = agen[agenK(o['Agen Nama'])] || [];
      const kab = g(mr, 'Kode Desa').substring(0, 5);
      const hit = c2.filter((a) => a[1] === kab);
      o['Agen SoldTo'] =
        (hit[0] || (c2.length === 1 ? c2[0] : []))![0] ||
        (o['Agen Nama'] === g(mr, 'Agen Nama') ? g(mr, 'Agen SoldTo') : '');
    }
    if (!isAgen(u) && o['Agen SoldTo']) {
      const nmA = AN[str(o['Agen SoldTo']).trim()];
      if (nmA) o['Agen Nama'] = nmA;
    }
    o['Tahap'] = String(trxStage(o));
    if (cur) {
      const chg = trxAgenChange(
        cur,
        { s: str(cur['Agen SoldTo'] || '').trim(), n: str(cur['Agen Nama'] || '').trim() },
        o,
        u,
        'Unggah PO',
        now(c),
      );
      if (chg) res.agenLog = chg;
    }
    const w2 = wPre;
    if (!isAgen(u) && o['Batal'] !== 'Ya') {
      const mS = g(mr, 'Agen SoldTo');
      const mN = g(mr, 'Agen Nama');
      const mSt = g(mr, 'Agen Status');
      const pS = str(o['Agen SoldTo'] || '').trim();
      if (!mS && !mN) {
        if (pS) {
          res.setAgen = {
            id,
            s: pS,
            n: str(o['Agen Nama'] || ''),
            st: 'Ditugaskan',
            cocok: 'Dipilih dari master (PO)',
            baru: true,
          };
          res.agenInfo = 'agen lokasi ditetapkan: ' + str(o['Agen Nama'] || pS);
        } else w2.push('lokasi belum punya agen dan agen PO belum ada SoldTo (agen lokasi tidak diisi)');
      } else if (cur && pS && pS !== mS && mS === str(cur['Agen SoldTo'] || '').trim()) {
        res.setAgen = {
          id,
          s: pS,
          n: str(o['Agen Nama'] || ''),
          st: 'Ditugaskan',
          cocok: 'Dipilih dari master (PO)',
          ganti: (mS ? mS + ' - ' : '') + mN,
        };
        res.agenInfo = 'agen lokasi ikut diganti: ' + (mN || mS) + ' → ' + str(o['Agen Nama'] || pS);
      } else if (!mSt && pS && pS === mS) {
        res.setAgen = { id, s: mS, n: mN, st: 'Ditugaskan', cocok: g(mr, 'Agen Cocok Master') };
        res.agenInfo = 'status agen lokasi → Ditugaskan';
      }
      if (res.setAgen) {
        mr['Agen SoldTo'] = res.setAgen.s;
        mr['Agen Nama'] = res.setAgen.n;
        mr['Agen Status'] = res.setAgen.st;
      }
    }
    if (o['Diterima KDKMP'] === 'Ya' && !(parseLamp(o['Lampiran']).f_serah || []).length)
      w2.push('foto serah terima belum ada');
    if (o['Status Tagih'] === 'Sudah Ditagih' && !(parseLamp(o['Lampiran']).f_tagih || []).length)
      w2.push('dokumen penagihan belum ada');
    if (!agen[agenK(o['Agen Nama'] || '')] && !o['Agen SoldTo']) w2.push('agen tidak ada di master agen');
    const stg = stageOf((await idxOf(c, [mr]))[0]!);
    if (stg !== 3) w2.push('KDKMP belum tercatat sudah penyaluran LPG');
    res.warn = w2.join('; ');
    if (cur) {
      const after = JSON.parse(JSON.stringify(o)) as Obj;
      const b0 = JSON.parse(before) as Obj;
      const beda = TRX_COLS.filter(
        (cc) => !['Tahap', 'Update', 'Update Oleh'].includes(cc) && str(b0[cc] || '') !== str(after[cc] || ''),
      );
      if (!beda.length && !res.setAgen) {
        out.push({ ...res, aksi: 'Sama', pesan: 'Tidak ada perubahan' });
        continue;
      }
      if (!beda.length) {
        res.aksi = 'Ubah';
        res.pesan = res.agenInfo ?? '';
        delete res.agenInfo;
        o['Update'] = ts;
        o['Update Oleh'] = u.Nama + ' (unggah massal)';
        res.o = o;
        res.cur = cur;
        out.push(res);
        ok.push(res);
        continue;
      }
      res.aksi = 'Ubah';
      res.pesan =
        beda
          .slice(0, 6)
          .map((cc) => cc + ': ' + str(b0[cc] || '-') + ' → ' + str(after[cc] || '-'))
          .join(' • ') + (beda.length > 6 ? ' • +' + (beda.length - 6) + ' kolom' : '');
    } else {
      res.aksi = 'Tambah';
      res.pesan =
        (o['Jenis Dok'] === 'RFQ' ? 'RFQ' : 'PO') + ' • ' + str(o['Qty PO']) + ' tabung • tahap ' + str(o['Tahap']);
    }
    if (res.agenInfo) res.pesan += ' • ' + res.agenInfo;
    o['Update'] = ts;
    o['Update Oleh'] = u.Nama + ' (unggah massal)';
    res.o = o;
    res.cur = cur;
    out.push(res);
    ok.push(res);
  }
  const sum: Record<string, number> = {
    total: out.length,
    tambah: 0,
    ubah: 0,
    sama: 0,
    lewati: 0,
    error: 0,
    peringatan: 0,
  };
  out.forEach((r) => {
    sum[r.aksi.toLowerCase()]!++;
    if (r.warn && (r.aksi === 'Tambah' || r.aksi === 'Ubah')) sum.peringatan!++;
  });
  if (commit && ok.length) {
    await c.locked(async (t) => {
      for (const r of ok) {
        const vals: Obj = {};
        TRX_COLS.forEach((cc) => (vals[cc] = r.o![cc] === undefined ? '' : r.o![cc]));
        if (r.cur) await updateRow(t.db, TRANSAKSI, r.cur._row, vals);
        else await appendRow(t.db, TRANSAKSI, vals);
      }
      await appendRows(
        t.db,
        LOG_TRANSAKSI,
        ok.map((r) => {
          const lo: Obj = { ...r.o };
          delete lo._row;
          return {
            Timestamp: ts,
            'PO ID': r.o!['PO ID'],
            'ID KDKMP': r.o!['ID KDKMP'],
            Petugas: u.Nama,
            Email: u.Email,
            Tahap: r.o!['Tahap'],
            JSON: JSON.stringify(lo),
          };
        }),
      );
      await logAgen(
        t,
        ok.filter((r) => r.agenLog).map((r) => r.agenLog!),
      );
      const sa = ok.filter((r) => r.setAgen);
      const alog: string[][] = [];
      for (const r of sa) {
        const m0 = byId[r.setAgen!.id];
        if (!m0) continue;
        const v: Obj = {
          'Agen SoldTo': r.setAgen!.s,
          'Agen Nama': r.setAgen!.n,
          'Agen Status': r.setAgen!.st,
          'Agen Cocok Master': r.setAgen!.cocok,
        };
        if (r.setAgen!.ganti) {
          v['Agen Sebelumnya'] = r.setAgen!.ganti;
          v['Agen Diubah'] = ts;
        }
        await updateRow(t.db, KDKMP, m0._row, v);
        if (r.setAgen!.baru)
          alog.push([
            ts,
            r.setAgen!.id,
            r.nama,
            g(m0, 'SBM'),
            '',
            '',
            r.setAgen!.s,
            r.setAgen!.n,
            'Unggah PO ' + r.noPo,
            'Penugasan awal (agen dari PO)',
            u.Nama,
          ]);
      }
      await logAgen(t, alog);
      await audit(t, u.Email, u.Nama, 'UNGGAH PO MASSAL', '', sum.tambah + ' tambah, ' + sum.ubah + ' ubah');
    });
    c.memo.clear();
  }
  sum.agenBaru = out.filter((r) => r.setAgen && r.setAgen.baru).length;
  out.forEach((r) => {
    delete r.o;
    delete r.cur;
    delete r.agenLog;
    delete r.setAgen;
    delete r.agenInfo;
  });
  return { commit, summary: sum, rows: out, trx: commit ? await getTrx(c, u) : null };
}
