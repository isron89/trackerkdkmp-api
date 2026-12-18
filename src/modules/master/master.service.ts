/**
 * Unggahan massal master KDKMP & unduhan DDMS (Code.gs:1625–2242):
 * ddmsExport_, bulkDdms_, kodeAgrinas_, bulkPrio_, bulkPrioUbah_, sbmInfo_, sbmCek_, bulkSbmUbah_, bulkOps_.
 * Logika disalin baris demi baris; penulisan kolom (writeCols_/setValues) diganti UPDATE per baris yang berubah.
 */
import { appendRows, updateRow, updateWhere, type LRow } from '../../legacy/book.js';
import { kabCode, str } from '../../legacy/gas.js';
import {
  AGEN,
  KDKMP,
  REF_DDMS,
  REF_DDMS_BANK,
  REF_DDMS_PROV,
  REF_DDMS_WILAYAH,
  RIWAYAT_PRIORITAS,
  RIWAYAT_SBM,
  TRANSAKSI,
  LOG_PENGECEKAN,
} from '../../legacy/sheets.js';
import { readSheet } from '../../legacy/book.js';
import { audit, trxAktif, trxRead, type TrxRow } from '../core/data.js';
import { fail, now, type Ctx, type LUser } from '../core/ctx.js';
import { inScope, isFull } from '../core/scope.js';
import { idxCtx, rowToIdx, stageOf } from '../lokasi/index.service.js';
import { rebuildMapRekap } from '../map/map.service.js';
import { bulkDate, logAgen } from '../trx/trx.util.js';
import { ck, g, haversine, idxRefreshIds, master, readRef, summary, type Obj, type Res } from './master.util.js';

/* ------------------------------------------------------------------ */
/*  Excel pendaftaran outlet di DDMS                                   */
/* ------------------------------------------------------------------ */
export const DDMS_COLS = [
  'No', 'Nama Agen', 'Sold to Agen', 'Wilayah Agen', 'ID Wilayah Agen', 'Provinsi', 'ID Provinsi', 'Kabupaten/ Kota', 'ID Kabupaten/ Kota',
  'Kecamatan', 'ID Kecamatan', 'Kelurahan', 'ID Kelurahan', 'RT', 'RW', 'Kode Pos', 'Alamat', 'Latitude', 'Longitude', 'Nama Outlet', 'Email', 'No HP',
  'No KTP', 'Nama Pemilik/ Pengurus', 'Nomor NIB', 'Jumlah Tabung Kontrak (Tabung/ Bulan)', 'Tipe Pembayaran', 'No Rekening', 'Nama Bank', 'ID Bank', 'Nama Akun Bank',
]; // prettier-ignore
export const DDMS_WAJIB = [
  'Nama Agen', 'Wilayah Agen', 'Provinsi', 'Kabupaten/ Kota', 'Kecamatan', 'Kelurahan', 'Kode Pos', 'Nama Outlet', 'Email', 'No KTP',
  'Nama Pemilik/ Pengurus', 'Jumlah Tabung Kontrak (Tabung/ Bulan)', 'Tipe Pembayaran',
]; // prettier-ignore
const DDMS_BANK_ALIAS: Record<string, string> = {
  BRI: 'Bank Rakyat Indonesia (BRI)',
  BNI: 'Bank Negara Indonesia (BNI)',
  Mandiri: 'Bank Mandiri',
  BSI: 'Bank Syariah Indonesia (BSI)',
  BTN: 'Bank Tabungan Negara (BTN)',
};

/** jawaban form pengecekan terakhir per ID (kolom JSON Log_Pengecekan) */
async function lastCek(c: Ctx, sel: Record<string, unknown>): Promise<Record<string, Obj>> {
  const last: Record<string, Obj> = {};
  (await readSheet(c.db, LOG_PENGECEKAN, { headers: ['ID', 'JSON'] })).forEach((r) => {
    const id = str(r.ID);
    if (!sel[id]) return;
    try {
      last[id] = JSON.parse(str(r.JSON)) as Obj;
    } catch {
      /* baris rusak dilewati, seperti kode lama */
    }
  });
  return last;
}

/** ddmsExport_ (Code.gs:1637) */
export async function ddmsExport(c: Ctx, ids0: unknown, u: LUser) {
  const ids = Array.isArray(ids0) ? ids0 : [];
  if (!ids.length) fail('Tidak ada lokasi yang dipilih.');
  if (ids.length > 30000) fail('Terlalu banyak lokasi.');
  const want: Record<string, number> = {};
  ids.forEach((id, i) => (want[str(id)] = i + 1));
  const mv = await master(c);
  const pick: LRow[] = [];
  for (const r of mv) {
    const id = str(r.ID);
    if (want[id] && (await inScope(c, u, g(r, 'SAM'), g(r, 'SBM'), ''))) pick.push(r);
  }
  pick.sort((a, b) => want[str(a.ID)]! - want[str(b.ID)]!);
  if (!pick.length) fail('Lokasi di luar cakupan akun Anda.');
  const sel: Record<string, 1> = {};
  pick.forEach((r) => (sel[str(r.ID)] = 1));
  const last = await lastCek(c, sel);
  const po: Record<string, TrxRow> = {};
  try {
    (await trxRead(c)).forEach((o) => {
      if (!sel[o['ID KDKMP']] || !trxAktif(o)) return;
      const cur = po[o['ID KDKMP']];
      if (!cur || str(o['Tgl PO']) > str(cur['Tgl PO'])) po[o['ID KDKMP']] = o;
    });
  } catch {
    /* PO opsional */
  }
  const ref: Record<string, unknown[]> = {};
  (await readRef(c, REF_DDMS, 10)).forEach((r) => (ref[str(r[0])] = r));
  const wilRows = await readRef(c, REF_DDMS_WILAYAH, 3);
  const wil: Record<string, [unknown, string]> = {};
  wilRows.forEach((r) => (wil[kabCode(r[0])] = [r[1], str(r[2])]));
  const refs = {
    wilayah: wilRows.map((r) => [r[1], str(r[2])]),
    prov: await readRef(c, REF_DDMS_PROV, 2),
    bank: await readRef(c, REF_DDMS_BANK, 2),
  };
  if (!Object.keys(ref).length) fail('Sheet referensi DDMS (Ref_DDMS) belum ada. Impor file Ref_DDMS lalu coba lagi.');
  const bankId: Record<string, unknown> = {};
  refs.bank.forEach((r) => (bankId[str(r[1]).toLowerCase()] = r[0]));
  const agKab: Record<string, string> = {};
  (await readRef(c, AGEN, 3)).forEach((r) => (agKab[str(r[0])] = kabCode(r[2])));
  const rows: unknown[][] = [];
  const cek: unknown[][] = [];
  pick.forEach((r, i) => {
    const id = str(r.ID);
    const a = last[id] ?? {};
    const p = (po[id] ?? {}) as Partial<TrxRow>;
    const kd = g(r, 'Kode Desa');
    const d = ref[kd] ?? [];
    const ket: string[] = [];
    const agNama = g(r, 'Agen Nama') || p['Agen Nama'] || '';
    const sold = g(r, 'Agen SoldTo') || p['Agen SoldTo'] || '';
    if (!g(r, 'Agen Nama') && p['Agen Nama']) ket.push('agen dari PO ' + str(p['No PO']));
    const kabAg = sold && agKab[sold] ? agKab[sold] : kd.substring(0, 5);
    const w = wil[kabAg] ?? [];
    if (sold && !agKab[sold]) ket.push('wilayah agen = kab/kota KDKMP (SoldTo tidak ada di master agen)');
    if (!d.length) ket.push(kd ? 'kode desa tidak ada di referensi DDMS' : 'kode desa belum terverifikasi');
    else if (d[9] && !/^kec persis, kel persis$/.test(str(d[9]))) ket.push('wilayah DDMS: ' + str(d[9]));
    const al = g(r, 'Alamat');
    let rt = str(a.ddms_rt || '') || g(r, 'DDMS RT');
    let rw = str(a.ddms_rw || '') || g(r, 'DDMS RW');
    const mm = /\bRT\.?\s*0*(\d{1,3})\s*[/,]?\s*RW\.?\s*0*(\d{1,3})/i.exec(al);
    if (mm) {
      rt = rt || mm[1]!;
      rw = rw || mm[2]!;
    }
    const hp = g(r, 'No HP').replace(/[^\d]/g, '').replace(/^62/, '0');
    const bank =
      a.ddms_bank === 'Bank lain'
        ? str(a.ddms_bank_lain || '')
        : DDMS_BANK_ALIAS[str(a.ddms_bank)] || DDMS_BANK_ALIAS[str(a.bank)] || g(r, 'DDMS Bank') || '';
    const kontrak = str(a.ddms_kontrak || '') || g(r, 'DDMS Qty Kontrak') || str(p['Qty PO'] || '');
    if (!a.ddms_kontrak && !g(r, 'DDMS Qty Kontrak') && p['Qty PO'])
      ket.push('tabung kontrak = qty PO ' + str(p['No PO']));
    const v: unknown[] = [
      i + 1, agNama, sold, w[1] || '', w[0] || '', d[2] || '', d[1] || '', d[4] || '', d[3] || '', d[6] || '', d[5] || '', d[8] || '', d[7] || '',
      rt, rw, g(r, 'Kode Pos'), al, g(r, 'Lat Survey') || g(r, 'Latitude'), g(r, 'Lng Survey') || g(r, 'Longitude'), g(r, 'Nama Koperasi'),
      g(r, 'Email') || str(a.ddms_email || ''), hp, g(r, 'No KTP Manajer') || str(a.ddms_ktp || ''), g(r, 'Nama Manajer') || str(a.ddms_pengurus || ''),
      str(a.ddms_nib || g(r, 'DDMS NIB') || ''), kontrak ? Number(kontrak) : '',
      str(a.ddms_bayar || '') || g(r, 'DDMS Tipe Bayar') || '', str(a.ddms_rek || g(r, 'DDMS No Rekening') || ''), bank,
      bank ? (bankId[bank.toLowerCase()] ?? '') : '', str(a.ddms_akun || '') || g(r, 'DDMS Nama Akun Bank') || '',
    ]; // prettier-ignore
    const kosong = DDMS_WAJIB.filter((cc) => {
      const x = v[DDMS_COLS.indexOf(cc)];
      return x === '' || x === null || x === undefined;
    });
    rows.push(v);
    cek.push([
      i + 1, id, g(r, 'Nama Koperasi'), g(r, 'SBM'), kosong.length ? 'Belum lengkap' : 'Lengkap', kosong.join(', '), ket.join(' • '),
      g(r, 'DDMS Status') || 'Belum didaftarkan', g(r, 'DDMS No Registrasi'),
    ]); // prettier-ignore
  });
  await audit(c, u.Email, u.Nama, 'UNDUH DDMS', '', rows.length + ' lokasi');
  return { cols: DDMS_COLS, wajib: DDMS_WAJIB, rows, cek, refs, ts: now(c) };
}

/* ------------------------------------------------------------------ */
/*  Unggah massal status & nomor registrasi DDMS                       */
/* ------------------------------------------------------------------ */
const DDMS_EXTRA: [string, string, 'ddms' | 'isi' | 'hp' | 'coord'][] = [
  ['Status Approval', 'DDMS Status Approval', 'ddms'], ['Qty Kontrak', 'DDMS Qty Kontrak', 'ddms'], ['Tipe Pembayaran', 'DDMS Tipe Bayar', 'ddms'],
  ['RT', 'DDMS RT', 'ddms'], ['RW', 'DDMS RW', 'ddms'], ['Nomor NIB', 'DDMS NIB', 'ddms'], ['No Rekening', 'DDMS No Rekening', 'ddms'],
  ['Nama Bank', 'DDMS Bank', 'ddms'], ['Nama Akun Bank', 'DDMS Nama Akun Bank', 'ddms'],
  ['Nama Pemilik', 'Nama Manajer', 'isi'], ['No HP Pemilik', 'No HP', 'hp'], ['Email Pangkalan', 'Email', 'isi'], ['Alamat', 'Alamat', 'isi'],
  ['Kode Pos', 'Kode Pos', 'isi'], ['No Agen', 'Agen SoldTo', 'isi'], ['Latitude', 'Latitude', 'coord'], ['Longitude', 'Longitude', 'coord'],
]; // prettier-ignore

/** cekNoReg_ (Code.gs:2243) */
export function cekNoReg(no: unknown, soldto: unknown, kodePos: unknown, lama: unknown, st0: string) {
  const w: string[] = [];
  const d = str(no || '').replace(/\D/g, '');
  if (!d) return w;
  if (d.length !== 16) w.push('format No Registrasi tidak standar (' + d.length + ' digit; KDKMP di DDMS 16 digit)');
  const sold = d.length >= 10 ? d.slice(6, d.length - 3).replace(/^0+/, '') : '';
  const s0 = str(soldto || '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
  if (sold && s0 && sold !== s0)
    w.push('nomor memuat SoldTo ' + sold + ', agen KDKMP ini ' + s0 + ' (kemungkinan nomor pangkalan/agen lain)');
  const kp = d.length === 16 || d.length === 15 ? d.slice(1, 6) : '';
  if (kp && kodePos && kp !== str(kodePos)) w.push('kode pos di nomor ' + kp + ' ≠ ' + str(kodePos));
  const l = str(lama || '').replace(/\D/g, '');
  if (l && l !== d) w.push('menimpa nomor lama ' + str(lama));
  if (/belum/.test(st0 || ''))
    w.push('status di file "Belum didaftarkan" tetapi No Registrasi diisi → dianggap Sudah terdaftar');
  return w;
}

/** bulkDdms_ (Code.gs:1709) */
export async function bulkDdms(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 30000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const v = await master(c);
  const byId: Record<string, number> = {};
  const byCode: Record<string, number[]> = {};
  const byIid: Record<string, number> = {};
  const byReg: Record<string, number> = {};
  v.forEach((r, i) => {
    byId[g(r, 'ID')] = i;
    const cc = ck(g(r, 'NIK Koperasi'));
    if (cc) (byCode[cc] ??= []).push(i);
    byIid[g(r, 'Internal ID')] = i;
    const nr = g(r, 'DDMS No Registrasi');
    if (nr) byReg[nr.toUpperCase()] = i;
  });
  const nk = (x: unknown) =>
    str(x || '')
      .toLowerCase()
      .replace(/^(kabupaten|kab\.?|kota administrasi|kota adm\.?|kota)\s+/, '')
      .replace(/\(.*?\)/g, '')
      .replace(/[^a-z0-9]/g, '');
  const isK = (x: unknown) => /^kota/i.test(str(x || '').trim());
  const W: Record<'w' | 'kn' | 'n' | 'd', Record<string, number[]>> = { w: {}, kn: {}, n: {}, d: {} };
  const put = (o: Record<string, number[]>, k: string, i: number) => (o[k] ??= []).push(i);
  v.forEach((r, i) => {
    const kb = nk(g(r, 'Kab/Kota')) + (isK(g(r, 'Kab/Kota')) ? '#k' : '');
    put(W.w, kb + '|' + nk(g(r, 'Kecamatan')) + '|' + nk(g(r, 'Desa/Kel')), i);
    put(W.n, kb + '|' + nk(g(r, 'Nama Koperasi')), i);
    put(W.kn, kb + '|' + nk(g(r, 'Kecamatan')) + '|' + nk(g(r, 'Nama Koperasi')), i);
    put(W.d, kb + '|' + nk(g(r, 'Desa/Kel')), i);
  });
  const agNm: Record<string, string> = {};
  (await readRef(c, AGEN, 2)).forEach((a) => (agNm[str(a[0]).trim()] = str(a[1]).trim()));
  const X = await idxCtx(c);
  const out: Res[] = [];
  const ok: Res[] = [];
  const seen: Record<string, number> = {};
  const regSeen: Record<string, number> = {};
  for (let k = 0; k < rows.length; k++) {
    const r = rows[k] ?? {};
    const res: Res = { baris: (r._baris as number) || k + 2, id: '', nama: '', aksi: '', pesan: '', warn: '' };
    const no_ = (e: string) => {
      res.aksi = 'Error';
      res.pesan = e;
      out.push(res);
    };
    const idIn = str(r['ID KDKMP'] || '').trim();
    const code = str(r['Kode KDKMP'] || '').trim();
    let i: number | undefined;
    const noReg = str(r['No Registrasi'] || '')
      .trim()
      .toUpperCase();
    if (idIn) {
      i = byId[idIn];
      if (i === undefined) {
        no_('ID KDKMP tidak dikenal: ' + idIn);
        continue;
      }
    } else if (code) {
      const iid = /(\d{3}\.\d{3}\.\d{3}\.\d{3})/.exec(code);
      const cc = byCode[ck(code)] ?? [];
      if (iid && byIid[iid[1]!] !== undefined) i = byIid[iid[1]!];
      else if (cc.length === 1) i = cc[0];
      else {
        no_(cc.length ? 'Kode KDKMP ganda: isi kolom ID KDKMP' : 'Kode KDKMP tidak dikenal: ' + code);
        continue;
      }
    } else if (r['No Registrasi'] && byReg[noReg] !== undefined) i = byReg[noReg];
    else if (r['Kota'] && (r['Kelurahan'] || r['Nama Pangkalan'])) {
      const kb = nk(r['Kota']) + (isK(r['Kota']) ? '#k' : '');
      let t = W.w[kb + '|' + nk(r['Kecamatan']) + '|' + nk(r['Kelurahan'])] ?? [];
      if (t.length !== 1) t = W.kn[kb + '|' + nk(r['Kecamatan']) + '|' + nk(r['Nama Pangkalan'])] ?? [];
      if (t.length !== 1) t = W.n[kb + '|' + nk(r['Nama Pangkalan'])] ?? [];
      if (t.length !== 1) t = W.d[kb + '|' + nk(r['Kelurahan'])] ?? [];
      if (t.length !== 1) {
        no_(
          'KDKMP tidak ditemukan dari wilayah: ' +
            [r['Kota'], r['Kecamatan'], r['Kelurahan']].map((x) => (x == null ? '' : str(x))).join(' / ') +
            (t.length ? ' (' + t.length + ' kandidat)' : ''),
        );
        continue;
      }
      i = t[0];
    } else {
      no_('Isi ID KDKMP, Kode KDKMP, atau Kab/Kota + Kecamatan + Kelurahan');
      continue;
    }
    const row = v[i!]!;
    res.id = g(row, 'ID');
    res.nama = g(row, 'Nama Koperasi');
    if (!(await inScope(c, u, g(row, 'SAM'), g(row, 'SBM'), ''))) {
      no_('KDKMP di luar cakupan akun Anda');
      continue;
    }
    if (seen[res.id]) {
      no_('KDKMP ganda di file (baris ' + seen[res.id] + ')');
      continue;
    }
    seen[res.id] = res.baris;
    const no = (r['No Registrasi'] == null ? '' : str(r['No Registrasi'])).trim();
    const st0 = str(r['Status DDMS'] || '').toLowerCase();
    const tgl = r['Tgl Registrasi'] !== '' && r['Tgl Registrasi'] != null ? bulkDate(r['Tgl Registrasi']) : '';
    if (tgl === null) {
      no_('Tgl Registrasi tidak dikenal (pakai yyyy-mm-dd atau dd/mm/yyyy)');
      continue;
    }
    const st = no
      ? 'Sudah terdaftar'
      : /proses/.test(st0)
        ? 'Proses pendaftaran'
        : /belum/.test(st0)
          ? 'Belum didaftarkan'
          : /terdaftar|sudah/.test(st0)
            ? 'Sudah terdaftar'
            : '';
    if (!st) {
      res.aksi = 'Lewati';
      res.pesan = 'No Registrasi & Status kosong';
      out.push(res);
      continue;
    }
    if (st === 'Sudah terdaftar' && !no) {
      no_('Status sudah terdaftar tetapi No Registrasi kosong');
      continue;
    }
    if (no) {
      const other = byReg[no.toUpperCase()];
      if (other !== undefined && other !== i) {
        no_('No Registrasi ' + no + ' sudah dipakai ' + g(v[other], 'ID') + ' (' + g(v[other], 'Nama Koperasi') + ')');
        continue;
      }
      if (regSeen[no.toUpperCase()]) {
        no_('No Registrasi ganda di file (baris ' + regSeen[no.toUpperCase()] + ')');
        continue;
      }
      regSeen[no.toUpperCase()] = res.baris;
    }
    const lama = g(row, 'DDMS No Registrasi');
    if (lama && u.Role !== 'Pusat' && (st !== 'Sudah terdaftar' || no !== lama)) {
      no_('No Registrasi sudah tercatat (' + lama + '). Perubahan nomor/status DDMS hanya dapat dilakukan tim Pusat');
      continue;
    }
    const nw: Record<string, string> = {
      'DDMS Status': st,
      'DDMS No Registrasi': st === 'Sudah terdaftar' ? no : '',
      'DDMS Tgl Registrasi': st === 'Sudah terdaftar' ? tgl || g(row, 'DDMS Tgl Registrasi') : '',
    };
    if (st === 'Belum didaftarkan' && !g(row, 'DDMS Status')) {
      delete nw['DDMS Status'];
      delete nw['DDMS No Registrasi'];
      delete nw['DDMS Tgl Registrasi'];
    }
    const konflik: string[] = [];
    DDMS_EXTRA.forEach((e) => {
      let val = r[e[0]];
      if (val === undefined || val === null || str(val).trim() === '') return;
      val = str(val).trim();
      if (e[2] === 'hp') val = (val as string).replace(/[^\d]/g, '').replace(/^62/, '0');
      const sv = val as string;
      if (e[2] === 'ddms') {
        nw[e[1]] = sv;
        return;
      }
      const curv = g(row, e[1]);
      if (!curv) nw[e[1]] = sv;
      else if (e[2] === 'coord') {
        if (Math.abs(Number(curv) - Number(sv)) > 0.01)
          konflik.push(e[1] + ' berbeda > 1 km (tracker ' + curv + ', file ' + sv + ')');
      } else if (
        (e[2] === 'hp' ? curv.replace(/[^\d]/g, '').replace(/^62/, '0') : curv.toLowerCase().replace(/\s+/g, ' ')) !==
        (e[2] === 'hp' ? sv : sv.toLowerCase().replace(/\s+/g, ' '))
      )
        konflik.push(e[1] + ' di tracker "' + curv + '", di file "' + sv + '"');
    });
    if (nw['Agen SoldTo'] && !g(row, 'Agen Nama'))
      nw['Agen Nama'] = agNm[nw['Agen SoldTo']] || str(r['Nama Agen'] || '').trim();
    if (konflik.length) res.warn = 'Tidak ditimpa: ' + konflik.join('; ');
    const beda = Object.keys(nw).filter((cc) => g(row, cc) !== nw[cc]);
    if (!beda.length) {
      res.aksi = 'Sama';
      res.pesan = 'Tidak ada perubahan';
      out.push(res);
      continue;
    }
    res.aksi = g(row, 'DDMS Status') ? 'Ubah' : 'Tambah';
    res.pesan = beda
      .map((cc) => cc.replace('DDMS ', '') + ': ' + (g(row, cc) || '-') + ' → ' + (nw[cc] || '-'))
      .join(' • ');
    if (stageOf(rowToIdx(row, X)) !== 3)
      res.warn = (res.warn ? res.warn + ' • ' : '') + 'KDKMP belum tercatat sudah penyaluran LPG';
    const cek = cekNoReg(
      no,
      g(row, 'Agen SoldTo') || str(r['No Agen'] || ''),
      g(row, 'Kode Pos'),
      g(row, 'DDMS No Registrasi'),
      st0,
    );
    if (cek.length) res.warn = (res.warn ? res.warn + ' • ' : '') + cek.join(' • ');
    res.i = i;
    res.nw = nw;
    out.push(res);
    ok.push(res);
  }
  const sum = summary(out, { peringatan: 0 });
  out.forEach((r) => {
    if (r.warn && r.nw) sum.peringatan!++;
  });
  if (commit && ok.length) {
    await c.locked(async (t) => {
      const stamp = now(t);
      for (const r of ok)
        await updateRow(t.db, KDKMP, v[r.i!]!._row, {
          ...r.nw,
          'Update Terakhir': stamp,
          'Diupdate Oleh': u.Nama + ' (unggah DDMS)',
        });
      const lg: string[][] = [];
      ok.forEach((r) => {
        if (r.nw!['Agen SoldTo']) {
          const rw = v[r.i!]!;
          lg.push([
            stamp, g(rw, 'ID'), g(rw, 'Nama Koperasi'), g(rw, 'SBM'), '', '', str(r.nw!['Agen SoldTo']),
            str(r.nw!['Agen Nama'] || '') || g(rw, 'Agen Nama'), 'Unggah DDMS', 'Penugasan awal (SoldTo dari data DDMS)', u.Nama,
          ]); // prettier-ignore
        }
      });
      await logAgen(t, lg);
      await audit(t, u.Email, u.Nama, 'UNGGAH STATUS DDMS', '', sum.tambah + ' tambah, ' + sum.ubah + ' ubah');
    });
    c.memo.clear();
  }
  out.forEach((r) => {
    delete r.i;
    delete r.nw;
  });
  return { commit, summary: sum, rows: out };
}

/* ------------------------------------------------------------------ */
/*  Kode KDKMP Agrinas untuk unduhan Excel daftar lokasi               */
/* ------------------------------------------------------------------ */
/** kodeAgrinas_ (Code.gs:1823) */
export async function kodeAgrinas(c: Ctx, u: LUser) {
  const out: Record<string, [string, string, string]> = {};
  const full = isFull(u);
  for (const r of await master(c)) {
    const k = str(r.ID);
    const v = g(r, 'NIK Koperasi');
    const pc = g(r, 'PIC Agrinas');
    const km = g(r, 'Kodim');
    if (!k || !(v || pc || km)) continue;
    if (!full && !(await inScope(c, u, str(r.SAM), str(r.SBM), k))) continue;
    out[k] = [v, pc, km];
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Target prioritas 2026                                              */
/* ------------------------------------------------------------------ */
const PRIO_COLS = ['Prioritas 2026', 'Status Prioritas', 'PIC Agrinas', 'Kodim'];
const lc = (x: unknown) => str(x ?? '');

/** bulkPrio_ (Code.gs:1893): file = daftar lengkap; tanda lama yang tidak ada di file dihapus */
export async function bulkPrio(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 40000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const v = await master(c);
  const n = v.length;
  const byId: Record<string, number> = {};
  const byKode: Record<string, number> = {};
  v.forEach((r, i) => {
    byId[str(r.ID).trim()] = i;
    const k = lc(r['NIK Koperasi']).trim().toLowerCase();
    if (k) byKode[k] = i;
  });
  const cur = (i: number) => PRIO_COLS.map((cc) => v[i]![cc]);
  const outV: string[][] = v.map(() => ['', '', '', '']);
  const seen: Record<number, number> = {};
  const res: Res[] = [];
  rows.forEach((r, ri) => {
    const id = str(r['ID KDKMP'] || '').trim();
    const kode = str(r['Kode KDKMP Agrinas'] || '').trim();
    const x = byId[id] !== undefined ? byId[id] : byKode[kode.toLowerCase()];
    const o: Res = { baris: (r._baris as number) || ri + 2, id: '', nama: kode || id, aksi: '', pesan: '' };
    if (!id && !kode) return;
    if (x === undefined) {
      o.aksi = 'Error';
      o.pesan = 'Tidak ditemukan di data KDKMP';
      res.push(o);
      return;
    }
    o.id = str(v[x]!.ID);
    o.nama = str(v[x]!['Nama Koperasi']);
    if (seen[x]) {
      o.aksi = 'Lewati';
      o.pesan = 'Duplikat baris ' + seen[x];
      res.push(o);
      return;
    }
    seen[x] = o.baris;
    const nv = [
      'Ya',
      str(r['Status Prioritas'] || '').trim(),
      str(r['PIC Agrinas'] || '')
        .replace(/\s+/g, ' ')
        .trim(),
      str(r['Kodim'] || '').trim(),
    ];
    outV[x] = nv;
    const cv = cur(x);
    const was = /^ya$/i.test(lc(cv[0]));
    const beda = PRIO_COLS.filter((_cc, j) => str(cv[j] || '') !== nv[j]);
    o.aksi = !was ? 'Tambah' : beda.length ? 'Ubah' : 'Sama';
    o.pesan = !was
      ? 'Ditandai target prioritas' + (nv[1] ? ' • ' + nv[1] : '') + (nv[2] ? ' • PIC ' + nv[2] : '')
      : beda.length
        ? beda.join(', ') + ' diperbarui'
        : 'Sudah sesuai';
    res.push(o);
  });
  for (let i = 0; i < n; i++)
    if (/^ya$/i.test(lc(v[i]!['Prioritas 2026'])) && !seen[i])
      res.push({
        baris: 0,
        id: str(v[i]!.ID),
        nama: str(v[i]!['Nama Koperasi']),
        aksi: 'Ubah',
        pesan: 'Tanda prioritas dihapus (tidak ada di file)',
      });
  const sum = summary(res);
  if (commit && (sum.tambah || sum.ubah)) {
    await c.locked(async (t) => {
      for (let i = 0; i < n; i++) {
        const cv = cur(i);
        const nv = outV[i]!;
        if (PRIO_COLS.some((_cc, j) => lc(cv[j]) !== nv[j]))
          await updateRow(t.db, KDKMP, v[i]!._row, Object.fromEntries(PRIO_COLS.map((cc, j) => [cc, nv[j]])));
      }
      await audit(
        t,
        u.Email,
        u.Nama,
        'UNGGAH PRIORITAS 2026',
        '',
        sum.tambah + ' tambah, ' + sum.ubah + ' ubah, ' + sum.error + ' tidak ditemukan',
      );
    });
    c.memo.clear();
  }
  return { commit, summary: sum, rows: res };
}

/** bulkPrioUbah_ (Code.gs:1936): tambah / hapus sebagian, dicatat di Riwayat_Prioritas */
export async function bulkPrioUbah(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 20000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const v = await master(c);
  const byId: Record<string, number> = {};
  const byKode: Record<string, number> = {};
  v.forEach((r, i) => {
    byId[str(r.ID).trim()] = i;
    const k = lc(r['NIK Koperasi']).trim().toLowerCase();
    if (k) byKode[k] = i;
  });
  const desc = (x: string[]) =>
    /^ya$/i.test(x[0]!)
      ? 'Prioritas' + (x[1] ? ' • ' + x[1] : '') + (x[2] ? ' • PIC ' + x[2] : '') + (x[3] ? ' • ' + x[3] : '')
      : 'Bukan prioritas';
  const res: Res[] = [];
  const seen: Record<number, number> = {};
  const log: string[][] = [];
  const upd: { i: number; nv: string[] }[] = [];
  const ts = now(c);
  rows.forEach((r, ri) => {
    const id = str(r['ID KDKMP'] || '').trim();
    const kode = str(r['Kode KDKMP Agrinas'] || '')
      .trim()
      .toLowerCase();
    const o: Res = { baris: (r._baris as number) || ri + 2, id, nama: kode, aksi: '', pesan: '' };
    if (!id && !kode) return;
    const x = id ? byId[id] : byKode[kode];
    if (x === undefined) {
      o.aksi = 'Error';
      o.pesan = (id ? 'ID KDKMP' : 'Kode KDKMP Agrinas') + ' tidak ditemukan di data KDKMP';
      res.push(o);
      return;
    }
    o.id = str(v[x]!.ID);
    o.nama = str(v[x]!['Nama Koperasi']);
    if (seen[x]) {
      o.aksi = 'Lewati';
      o.pesan = 'Duplikat baris ' + seen[x];
      res.push(o);
      return;
    }
    seen[x] = o.baris;
    const ak = str(r['Aksi'] || '')
      .trim()
      .toLowerCase();
    const hapus = /^(hapus|kurang|keluar|batal|-)/.test(ak);
    if (ak && !hapus && !/^(tambah|masuk|ubah|perbarui|\+)/.test(ak)) {
      o.aksi = 'Error';
      o.pesan = 'Aksi tidak dikenal: "' + str(r['Aksi']) + '" (isi Tambah atau Hapus)';
      res.push(o);
      return;
    }
    const old = PRIO_COLS.map((cc) => lc(v[x]![cc]).trim());
    const was = /^ya$/i.test(old[0]!);
    let nv: string[];
    if (hapus) {
      if (!was) {
        o.aksi = 'Sama';
        o.pesan = 'Memang bukan target prioritas';
        res.push(o);
        return;
      }
      nv = ['', '', '', ''];
    } else {
      const f = [
        str(r['Status Prioritas'] || '').trim(),
        str(r['PIC Agrinas'] || '')
          .replace(/\s+/g, ' ')
          .trim(),
        str(r['Kodim'] || '').trim(),
      ];
      nv = r._persis === true ? ['Ya', f[0]!, f[1]!, f[2]!] : ['Ya', f[0] || old[1]!, f[1] || old[2]!, f[2] || old[3]!];
    }
    const beda = PRIO_COLS.filter((_cc, j) => old[j] !== nv[j]);
    if (!beda.length) {
      o.aksi = 'Sama';
      o.pesan = 'Sudah sesuai';
      res.push(o);
      return;
    }
    o.aksi = hapus || was ? 'Ubah' : 'Tambah';
    o.pesan = hapus
      ? 'Dihapus dari target prioritas'
      : !was
        ? 'Ditambahkan ke target prioritas' + (nv[1] ? ' • ' + nv[1] : '')
        : beda.join(', ') + ' diperbarui';
    res.push(o);
    upd.push({ i: x, nv });
    PRIO_COLS.forEach((cc, j) => (v[x]![cc] = nv[j]!));
    log.push([
      ts, o.id, o.nama, lc(v[x]!.SBM), hapus ? 'Hapus' : was ? 'Ubah' : 'Tambah', desc(old), desc(nv),
      str(r['Alasan'] || '').trim(), u.Nama || u.Email,
    ]); // prettier-ignore
  });
  const sum = summary(res);
  sum.hapus = res.filter((r) => r.pesan === 'Dihapus dari target prioritas').length;
  let idxOut: unknown = null;
  if (commit && upd.length) {
    idxOut = await c.locked(async (t) => {
      for (const x of upd)
        await updateRow(t.db, KDKMP, v[x.i]!._row, Object.fromEntries(PRIO_COLS.map((cc, j) => [cc, x.nv[j]])));
      const H = RIWAYAT_PRIORITAS.cols.map((cc) => cc.h);
      await appendRows(
        t.db,
        RIWAYAT_PRIORITAS,
        log.map((l) => Object.fromEntries(H.map((h, j) => [h, l[j]]))),
      );
      const o =
        log.length <= 25
          ? await idxRefreshIds(
              t,
              log.map((l) => l[1]!),
            )
          : null;
      await audit(
        t,
        u.Email,
        u.Nama,
        'UBAH LOKASI PRIORITAS',
        '',
        sum.tambah + ' tambah, ' + sum.hapus + ' hapus, ' + (sum.ubah! - sum.hapus!) + ' ubah',
      );
      return o;
    });
    c.memo.clear();
  }
  return { commit, summary: sum, rows: res, idx: idxOut };
}

/* ------------------------------------------------------------------ */
/*  Koreksi SBM lokasi                                                 */
/* ------------------------------------------------------------------ */
interface SbmInf {
  reg: string;
  sam: string;
  prov: string;
  n: number;
  provs: Record<string, number>;
}
/** sbmInfo_ (Code.gs:1996): SBM → regional/SAM/provinsi terbanyak */
export function sbmInfo(v: LRow[]): Record<string, SbmInf> {
  const cnt: Record<
    string,
    { reg: Record<string, number>; sam: Record<string, number>; prov: Record<string, number>; n: number }
  > = {};
  for (const r of v) {
    const sb = g(r, 'SBM');
    if (!sb || !g(r, 'ID')) continue;
    const x = (cnt[sb] ??= { reg: {}, sam: {}, prov: {}, n: 0 });
    x.n++;
    (
      [
        ['reg', 'Regional'],
        ['sam', 'SAM'],
        ['prov', 'Provinsi'],
      ] as const
    ).forEach(([k, h]) => {
      const val = g(r, h);
      if (val) x[k][val] = (x[k][val] ?? 0) + 1;
    });
  }
  const top = (o: Record<string, number>) => {
    let b = '';
    let n = -1;
    Object.keys(o).forEach((k) => {
      if (o[k]! > n) {
        n = o[k]!;
        b = k;
      }
    });
    return b;
  };
  const out: Record<string, SbmInf> = {};
  Object.keys(cnt).forEach((sb) => {
    const x = cnt[sb]!;
    out[sb] = { reg: top(x.reg), sam: top(x.sam), prov: top(x.prov), n: x.n, provs: x.prov };
  });
  return out;
}

/** sbmCek_ (Code.gs:2008): lokasi yang SBM-nya milik provinsi lain + usulan SBM */
export async function sbmCek(c: Ctx) {
  const v = await master(c);
  const I = sbmInfo(v);
  const num = (x: unknown) => {
    const n = Number(x);
    return isFinite(n) && n !== 0 ? n : null;
  };
  type Pt = [number | null, number | null, string, string];
  const bad: LRow[] = [];
  const okPts: Record<string, Pt[]> = {};
  for (const r of v) {
    const id = g(r, 'ID');
    const sb = g(r, 'SBM');
    const pv = g(r, 'Provinsi');
    if (!id || !sb || !pv) continue;
    const inf = I[sb];
    const share = inf ? (inf.provs[pv] ?? 0) / inf.n : 0;
    if (inf && inf.prov !== pv && share < 0.2) bad.push(r);
    else (okPts[pv] ??= []).push([num(g(r, 'Latitude')), num(g(r, 'Longitude')), sb, g(r, 'Kab/Kota')]);
  }
  const vote: Record<string, Record<string, number>> = {};
  const nearKab: Record<string, string> = {};
  bad.forEach((r) => {
    const pv = g(r, 'Provinsi');
    const kb = g(r, 'Kab/Kota');
    const la = num(g(r, 'Latitude'));
    const lo = num(g(r, 'Longitude'));
    const P = okPts[pv] ?? [];
    const k = pv + '|' + kb;
    const vk = (vote[k] ??= {});
    if (la !== null && lo !== null) {
      P.filter((p) => p[0] !== null && p[1] !== null)
        .map((p) => [haversine(la, lo, p[0]!, p[1]!), p] as const)
        .sort((a, b) => a[0] - b[0])
        .slice(0, 7)
        .forEach((d) => {
          vk[d[1][2]] = (vk[d[1][2]] ?? 0) + 1;
          nearKab[k + '|' + d[1][2]] = d[1][3];
        });
    } else P.forEach((p) => (vk[p[2]] = (vk[p[2]] ?? 0) + 0.001));
  });
  const out = bad.map((r) => {
    const pv = g(r, 'Provinsi');
    const kb = g(r, 'Kab/Kota');
    const k = pv + '|' + kb;
    const vk = vote[k] ?? {};
    const ks = Object.keys(vk).sort((a, b) => vk[b]! - vk[a]!);
    let tot = 0;
    ks.forEach((x) => (tot += vk[x]!));
    const us = ks[0] ?? '';
    const inf = I[g(r, 'SBM')];
    return {
      id: g(r, 'ID'),
      nama: g(r, 'Nama Koperasi'),
      kode: g(r, 'NIK Koperasi'),
      prov: pv,
      kab: kb,
      kec: g(r, 'Kecamatan'),
      reg: g(r, 'Regional'),
      sam: g(r, 'SAM'),
      sbm: g(r, 'SBM'),
      sbmProv: inf?.prov ?? '',
      usulan: us,
      usulanSam: us ? I[us]!.sam : '',
      usulanReg: us ? I[us]!.reg : '',
      dasar: us
        ? tot >= 1
          ? Math.round((100 * vk[us]!) / tot) +
            '% lokasi terdekat di ' +
            pv +
            ' ber-SBM ini' +
            (nearKab[k + '|' + us] ? ' (mis. ' + nearKab[k + '|' + us] + ')' : '')
          : 'SBM terbanyak di ' + pv + ' (lokasi tanpa koordinat)'
        : '',
    };
  });
  const daftar = Object.keys(I)
    .sort()
    .map((sb) => [sb, I[sb]!.sam, I[sb]!.reg, I[sb]!.prov, I[sb]!.n]);
  return { rows: out, sbm: daftar };
}

/** bulkSbmUbah_ (Code.gs:2039): Regional & SAM ikut SBM baru; PO, rekap MAP & Riwayat_SBM ikut */
export async function bulkSbmUbah(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 30000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const v = await master(c);
  const I = sbmInfo(v);
  const cols = ['Regional', 'SAM', 'SBM'];
  const byId: Record<string, number> = {};
  const byKode: Record<string, number> = {};
  const lcs: Record<string, string> = {};
  Object.keys(I).forEach((sb) => (lcs[sb.toLowerCase().replace(/\s+/g, ' ')] = sb));
  v.forEach((r, i) => {
    byId[g(r, 'ID')] = i;
    const k = g(r, 'NIK Koperasi').toLowerCase();
    if (k) byKode[k] = i;
  });
  const res: Res[] = [];
  const seen: Record<number, number> = {};
  const log: string[][] = [];
  const upd: { i: number; nv: string[] }[] = [];
  const ts = now(c);
  const chg: Record<string, string[]> = {};
  rows.forEach((r, ri) => {
    const id = str(r['ID KDKMP'] || '').trim();
    const kode = str(r['Kode KDKMP Agrinas'] || '')
      .trim()
      .toLowerCase();
    const sbIn = str(r['SBM Baru'] || '').trim();
    const o: Res = { baris: (r._baris as number) || ri + 2, id, nama: kode, aksi: '', pesan: '' };
    if (!id && !kode) return;
    const x = id ? byId[id] : byKode[kode];
    if (x === undefined) {
      o.aksi = 'Error';
      o.pesan = (id ? 'ID KDKMP' : 'Kode KDKMP Agrinas') + ' tidak ditemukan';
      res.push(o);
      return;
    }
    const row = v[x]!;
    o.id = g(row, 'ID');
    o.nama = g(row, 'Nama Koperasi');
    if (seen[x]) {
      o.aksi = 'Lewati';
      o.pesan = 'Duplikat baris ' + seen[x];
      res.push(o);
      return;
    }
    seen[x] = o.baris;
    if (!sbIn) {
      o.aksi = 'Lewati';
      o.pesan = 'SBM Baru kosong';
      res.push(o);
      return;
    }
    const sb = lcs[sbIn.toLowerCase().replace(/\s+/g, ' ')];
    if (!sb) {
      o.aksi = 'Error';
      o.pesan = 'SBM "' + sbIn + '" tidak dikenal (lihat sheet Daftar_SBM di template)';
      res.push(o);
      return;
    }
    const old = cols.map((cc) => lc(row[cc]).trim());
    const nv = [I[sb]!.reg, I[sb]!.sam, sb];
    if (old.join('|') === nv.join('|')) {
      o.aksi = 'Sama';
      o.pesan = 'Sudah ' + sb;
      res.push(o);
      return;
    }
    o.aksi = 'Ubah';
    o.pesan =
      old[2] +
      ' → ' +
      sb +
      (old[1] !== nv[1] ? ' (SAM ' + old[1] + ' → ' + nv[1] + ')' : '') +
      (old[0] !== nv[0] ? ' (Regional ' + old[0] + ' → ' + nv[0] + ')' : '');
    const pv = g(row, 'Provinsi');
    if (pv && I[sb]!.prov !== pv && !((I[sb]!.provs[pv] ?? 0) > 0))
      o.warn = sb + ' belum punya lokasi lain di ' + pv + ' — pastikan benar';
    res.push(o);
    upd.push({ i: x, nv });
    cols.forEach((cc, j) => (row[cc] = nv[j]!));
    chg[o.id] = nv;
    log.push([
      ts,
      o.id,
      o.nama,
      g(row, 'Kab/Kota'),
      old.join(' | '),
      nv.join(' | '),
      str(r['Alasan'] || '').trim(),
      u.Nama || u.Email,
    ]);
  });
  const sum = summary(res);
  let idxOut: unknown = null;
  if (commit && log.length) {
    idxOut = await c.locked(async (t) => {
      for (const x of upd)
        await updateRow(t.db, KDKMP, v[x.i]!._row, { Regional: x.nv[0], SAM: x.nv[1], SBM: x.nv[2] });
      let hit = 0;
      for (const [id, nv] of Object.entries(chg))
        hit += await updateWhere(t.db, TRANSAKSI, 'ID KDKMP', id, { SAM: nv[1], SBM: nv[2] });
      if (hit) sum.po = hit;
      const H = RIWAYAT_SBM.cols.map((cc) => cc.h);
      await appendRows(
        t.db,
        RIWAYAT_SBM,
        log.map((l) => Object.fromEntries(H.map((h, j) => [h, l[j]]))),
      );
      try {
        await rebuildMapRekap(t);
      } catch (e) {
        t.log.warn({ err: (e as Error).message }, 'sbm rekap');
      }
      t.memo.clear();
      const o =
        log.length <= 25
          ? await idxRefreshIds(
              t,
              log.map((l) => l[1]!),
            )
          : null;
      await audit(t, u.Email, u.Nama, 'UBAH SBM LOKASI', '', log.length + ' lokasi');
      return o;
    });
    c.memo.clear();
  }
  return { commit, summary: sum, rows: res, idx: idxOut };
}

/* ------------------------------------------------------------------ */
/*  Unggah gerai operasional / outlet LPG sudah penyaluran             */
/* ------------------------------------------------------------------ */
/** bulkOps_ (Code.gs:2137) */
export async function bulkOps(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 30000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const v = await master(c);
  const byId: Record<string, number> = {};
  const byCode: Record<string, number[]> = {};
  v.forEach((r, i) => {
    byId[g(r, 'ID')] = i;
    const cc = ck(g(r, 'NIK Koperasi'));
    if (cc) (byCode[cc] ??= []).push(i);
  });
  const X = await idxCtx(c);
  const out: Res[] = [];
  const ok: Res[] = [];
  const seen: Record<string, number> = {};
  const tgl0 = now(c).substring(0, 10);
  rows.forEach((r, k) => {
    const res: Res = { baris: (r._baris as number) || k + 2, id: '', nama: '', aksi: '', pesan: '', warn: '' };
    const no_ = (e: string) => {
      res.aksi = 'Error';
      res.pesan = e;
      out.push(res);
    };
    const idIn = str(r['ID KDKMP'] || '').trim();
    const code = str(r['Kode KDKMP'] || '').trim();
    let i: number;
    if (idIn) {
      const x = byId[idIn];
      if (x === undefined) return no_('ID KDKMP tidak dikenal: ' + idIn);
      i = x;
    } else if (code) {
      const cc = byCode[ck(code)] ?? [];
      if (cc.length !== 1)
        return no_(
          cc.length ? 'Kode KDKMP ganda: isi kolom ID KDKMP' : 'Kode KDKMP tidak ada di data tracker: ' + code,
        );
      i = cc[0]!;
    } else return no_('Isi ID KDKMP atau Kode KDKMP');
    const row = v[i]!;
    res.id = g(row, 'ID');
    res.nama = g(row, 'Nama Koperasi');
    if (seen[res.id]) {
      res.aksi = 'Lewati';
      res.pesan = 'Duplikat baris ' + seen[res.id];
      out.push(res);
      return;
    }
    seen[res.id] = res.baris;
    const tgl = r['Tgl Operasi'] ? bulkDate(r['Tgl Operasi']) : '';
    if (tgl === null) return no_('Tgl Operasi tidak dikenal');
    const idx = rowToIdx(row, X);
    const st = stageOf(idx);
    const gerai = /^gerai/i.test(str(r['Tahap'] || '').trim());
    const agR = g(row, 'Agen Status') === 'Rencana';
    const agK = !g(row, 'Agen Status') && !!(g(row, 'Agen SoldTo') || g(row, 'Agen Nama'));
    if ((gerai ? st >= 2 : st === 3) && !agR && !agK) {
      res.aksi = 'Sama';
      res.pesan = gerai ? 'Sudah tercatat gerai operasional' : 'Sudah tercatat sudah penyaluran';
      out.push(res);
      return;
    }
    const nw: Obj = {};
    const ket: string[] = [];
    if (!(Number(idx[9]) > 0)) {
      nw['Survey Status'] = 'Selesai';
      ket.push('survey ditandai selesai');
    }
    if (idx[10] !== 1) {
      nw['Operasional Status'] = 'Operasional';
      nw['Operasional Tgl'] = g(row, 'Operasional Tgl') || tgl || tgl0;
      ket.push('gerai → operasional');
    }
    const agKosong = !g(row, 'Agen Status') && (g(row, 'Agen SoldTo') || g(row, 'Agen Nama'));
    if (agR || agKosong) {
      nw['Agen Status'] = 'Ditugaskan';
      ket.push(agR ? 'agen rencana → ditugaskan' : 'status agen → ditugaskan');
    }
    if (!gerai) {
      nw['Outlet Status'] = 'Sudah Operasional';
      nw['Outlet Tgl'] = tgl || g(row, 'Outlet Tgl') || tgl0;
      ket.push('penyaluran LPG 3 kg → sudah penyaluran');
    }
    const sbmF = str(r['SBM'] || '').trim();
    if (sbmF && sbmF !== g(row, 'SBM'))
      res.warn = 'SBM di file "' + sbmF + '", di tracker "' + g(row, 'SBM') + '" (tidak diubah)';
    res.aksi = 'Ubah';
    res.pesan = 'Tahap ' + st + ' → ' + (gerai ? Math.max(st, 2) : 3) + ': ' + ket.join(', ');
    res.i = i;
    res.nw = nw;
    out.push(res);
    ok.push(res);
  });
  const sum = summary(out, { peringatan: 0 });
  out.forEach((r) => {
    if (r.warn && r.nw) sum.peringatan!++;
  });
  if (commit && ok.length) {
    await c.locked(async (t) => {
      const stamp = now(t);
      const who = u.Nama + ' (unggah gerai operasional / sudah penyaluran)';
      for (const r of ok)
        await updateRow(t.db, KDKMP, v[r.i!]!._row, { ...r.nw, 'Update Terakhir': stamp, 'Diupdate Oleh': who });
      await audit(
        t,
        u.Email,
        u.Nama,
        'UNGGAH OUTLET OPERASIONAL',
        '',
        ok.length + ' lokasi diperbarui (gerai operasional / sudah penyaluran)',
      );
    });
    c.memo.clear();
  }
  out.forEach((r) => {
    delete r.i;
    delete r.nw;
  });
  return { commit, summary: sum, rows: out };
}
