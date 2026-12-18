/**
 * Tambah lokasi KDKMP baru (tambahLokasi_, Code.gs:2291), monitor cek ulang gerai
 * (setCekUlang_, notifCekUlang, kirimNotifCek_, Code.gs:2440–2520) dan unduhan data survey (surveyExport_, Code.gs:511).
 */
import { appendRow, readSheet, type LRow } from '../../legacy/book.js';
import { esc, hariSejak, str } from '../../legacy/gas.js';
import { KDKMP, LOG_PENGECEKAN, WIL_DESA, WIL_KODEPOS } from '../../legacy/sheets.js';
import { FORMS_DATA } from '../../domain/legacy/forms.data.js';
import { audit, cfgSet, usersMap } from '../core/data.js';
import { fail, now, type Ctx, type LUser } from '../core/ctx.js';
import { inScope } from '../core/scope.js';
import { currentIndex, type IdxRow } from '../lokasi/index.service.js';
import { cekUlangCfg, wilJson } from '../lokasi/lokasi.service.js';
import { tindakLanjut } from '../forms/forms.service.js';
import { haversine, idxRefreshIds, type Obj, type Res } from './master.util.js';

const LOK_COLS = [
  'ID', 'NIK Koperasi', 'Nama Koperasi', 'Kode Desa', 'Provinsi', 'Kab/Kota', 'Kecamatan', 'Desa/Kel', 'Status Wilayah', 'Wilayah Asal', 'Alamat',
  'Latitude', 'Longitude', 'Status Koordinat', 'Regional', 'SAM', 'SBM', 'Nama Manajer', 'No HP', 'Email', 'Kode Pos', 'Prioritas 2026',
  'Status Prioritas', 'PIC Agrinas', 'Kodim', 'Update Terakhir', 'Diupdate Oleh',
]; // prettier-ignore
export const lokNorm = (s: unknown) =>
  str(s || '')
    .toLowerCase()
    .replace(/\b(kabupaten|kab\.?|kecamatan|kec\.?|desa|kelurahan|kel\.?)\s+/g, '')
    .replace(/[^a-z0-9]/g, '');
export const lokNama = (s: unknown) =>
  str(s || '')
    .toLowerCase()
    .replace(/koperasi|kelurahan|desa|merah\s*putih|kdkmp|kdmp|kkmp/g, '')
    .replace(/[^a-z0-9]/g, '');
export function lokKab(s: unknown) {
  const t = str(s || '')
    .toLowerCase()
    .trim();
  const kota = /^kota\b/.test(t);
  return (kota ? 'kota' : '') + lokNorm(t.replace(/^(kota\s+(adm\.?|administrasi)?|kabupaten|kab\.?)\s*/, ''));
}
const gs = (r: LRow, k: string) => (r[k] == null ? '' : str(r[k])).trim();

interface Add {
  o: Res;
  val: Obj;
}

/** tambahLokasi_ (Code.gs:2291). commit -> seluruh proses di dalam kunci */
export async function tambahLokasi(c0: Ctx, rows0: unknown, commit: boolean, u: LUser, opt0: unknown) {
  const opt = (opt0 && typeof opt0 === 'object' ? opt0 : {}) as { force?: boolean };
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 5000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const run = async (c: Ctx) => {
    const v = await readSheet(c.db, KDKMP);
    let maxN = 0;
    const byDesa: Record<string, string[]> = {};
    const byNik: Record<string, string> = {};
    const byNama: Record<string, string> = {};
    const sbmInfo: Record<string, { reg: string; sam: string }> = {};
    const kecS: Record<string, Record<string, number>> = {};
    const kabS: Record<string, Record<string, number>> = {};
    const pts: [number, number, string, string][] = [];
    for (const r of v) {
      const id = gs(r, 'ID');
      if (!id) continue;
      const mm = /^KDK(\d+)$/i.exec(id);
      if (mm) maxN = Math.max(maxN, Number(mm[1]));
      const kd = gs(r, 'Kode Desa');
      const nm = gs(r, 'Nama Koperasi');
      const nik = gs(r, 'NIK Koperasi').toLowerCase();
      const sb = gs(r, 'SBM');
      if (kd) (byDesa[kd] ??= []).push(id + ' ' + nm);
      if (nik) byNik[nik] = id;
      if (nm) byNama[lokNama(nm) + '|' + (kd ? kd.substring(0, 5) : lokKab(gs(r, 'Kab/Kota')))] = id;
      if (sb) {
        sbmInfo[sb] ??= { reg: gs(r, 'Regional'), sam: gs(r, 'SAM') };
        if (kd) {
          const a = (kecS[kd.substring(0, 8)] ??= {});
          a[sb] = (a[sb] ?? 0) + 1;
          const b = (kabS[kd.substring(0, 5)] ??= {});
          b[sb] = (b[sb] ?? 0) + 1;
        }
      }
      const la = parseFloat(gs(r, 'Latitude'));
      const lo = parseFloat(gs(r, 'Longitude'));
      if (isFinite(la) && isFinite(lo) && la) pts.push([la, lo, id, nm]);
    }
    const top = (o: Record<string, number> | undefined) => {
      let best = '';
      let n = 0;
      Object.keys(o ?? {}).forEach((k) => {
        if (o![k]! > n) {
          n = o![k]!;
          best = k;
        }
      });
      return best;
    };
    const W = await wilJson(c);
    const PROV: Record<string, string> = {};
    const KAB: Record<string, string> = {};
    const KEC: Record<string, string> = {};
    const kecByName: Record<string, string[]> = {};
    W.prov.forEach((x) => (PROV[x[0]!] = x[1]!));
    W.kab.forEach((x) => (KAB[x[0]!] = x[2]!));
    W.kec.forEach((x) => {
      KEC[x[0]!] = x[2]!;
      (kecByName[lokNorm(x[2])] ??= []).push(x[0]!);
    });
    const DESA: Record<string, [string, string, string]> = {};
    const desaByKec: Record<string, string[]> = {};
    (await readSheet(c.db, WIL_DESA)).forEach((x) => {
      const k = str(x.kode).trim();
      const kec = str(x.kode_kec).trim();
      DESA[k] = [kec, str(x.nama).trim(), str(x.jenis).trim()];
      (desaByKec[kec] ??= []).push(k);
    });
    const KP: Record<string, string> = {};
    (await readSheet(c.db, WIL_KODEPOS)).forEach((x) => (KP[str(x.kode_desa).trim()] = str(x.kode_pos).trim()));
    const res: Res[] = [];
    const add: Add[] = [];
    const seenDesa: Record<string, number> = {};
    const ts = now(c);
    const who = (u.Nama ? u.Nama : 'Sistem') + ' (tambah lokasi)';
    rows.forEach((r, ri) => {
      const o: Res = {
        baris: (r._baris as number) || ri + 2,
        id: '',
        nama: str(r['Nama Koperasi'] || '').trim(),
        aksi: '',
        pesan: '',
      };
      const err = (t: string) => {
        o.aksi = 'Error';
        o.pesan = t;
        res.push(o);
      };
      const skip = (t: string, code?: string) => {
        o.aksi = 'Lewati';
        o.pesan = t;
        if (code) o.kode = code;
        res.push(o);
      };
      // 1. wilayah
      let kd = str(r['Kode Desa'] || '')
        .trim()
        .replace(/\s/g, '');
      if (/^\d{10}$/.test(kd))
        kd = kd.substr(0, 2) + '.' + kd.substr(2, 2) + '.' + kd.substr(4, 2) + '.' + kd.substr(6);
      if (kd && !DESA[kd]) return err('Kode Desa ' + kd + ' tidak ada di referensi Kepmendagri');
      if (!kd) {
        const dn = lokNorm(r['Desa/Kel']);
        const kn = lokNorm(r['Kecamatan']);
        const bn = r['Kab/Kota'] ? lokKab(r['Kab/Kota']) : '';
        if (!dn || !kn) return err('Isi Kode Desa, atau nama Desa/Kel + Kecamatan (+ Kab/Kota)');
        const kecs = (kecByName[kn] ?? []).filter(
          (k) =>
            !bn || lokKab(KAB[k.substring(0, 5)]) === bn || lokNorm(KAB[k.substring(0, 5)]) === lokNorm(r['Kab/Kota']),
        );
        const hits: string[] = [];
        kecs.forEach((k) => (desaByKec[k] ?? []).forEach((d) => lokNorm(DESA[d]![1]) === dn && hits.push(d)));
        if (!hits.length)
          return err(
            'Desa "' + str(r['Desa/Kel']) + '" di Kec. ' + str(r['Kecamatan']) + (bn ? ', ' + str(r['Kab/Kota']) : '') +
              ' tidak ditemukan — isi Kode Desa',
          ); // prettier-ignore
        if (hits.length > 1) return err('Nama desa ganda (' + hits.join(', ') + ') — isi Kab/Kota atau Kode Desa');
        kd = hits[0]!;
      }
      const kec = kd.substring(0, 8);
      const kab = kd.substring(0, 5);
      const prov = kd.substring(0, 2);
      const dsn = DESA[kd]!;
      if (!o.nama) o.nama = (/^kel/i.test(dsn[2]) ? 'Koperasi Kelurahan ' : 'Koperasi Desa ') + dsn[1];
      // 2. duplikat
      let nik = str(r['Kode KDKMP Agrinas'] || r['NIK Koperasi'] || '')
        .trim()
        .toLowerCase();
      const auto = !nik;
      if (auto) nik = 'kdkmp_' + lokNorm(dsn[1]) + '_' + lokNorm(KEC[kec]);
      if (seenDesa[kd]) return skip('Desa ' + dsn[1] + ' dobel di file (baris ' + seenDesa[kd] + ')', 'file');
      if (!auto && byNik[nik]) return skip('Kode Agrinas ' + nik + ' sudah dipakai ' + byNik[nik], 'nik');
      const paksa = opt.force || /^(ya|y|1|true)$/i.test(str(r['Tetap Tambah'] || ''));
      if (byDesa[kd] && !paksa)
        return skip(
          'Desa ' +
            dsn[1] +
            ' sudah punya KDKMP: ' +
            byDesa[kd]!.join('; ') +
            ' — bila memang lokasi berbeda, isi "Tetap Tambah" = Ya',
          'desa',
        );
      if (byNama[lokNama(o.nama) + '|' + kab])
        return skip(
          'Nama koperasi sama sudah ada di kab/kota ini: ' + byNama[lokNama(o.nama) + '|' + kab] + ' — bedakan namanya',
          'nama',
        );
      if (auto) {
        const base = nik;
        let q = 2;
        while (byNik[nik]) nik = base + '_' + q++;
      }
      // 3. organisasi
      let sbm = str(r['SBM'] || '').trim();
      let info: { reg: string; sam: string } | undefined;
      if (sbm) {
        info = sbmInfo[sbm];
        if (!info) return err('SBM "' + sbm + '" tidak dikenal (belum ada di data KDKMP)');
      } else {
        sbm = top(kecS[kec]) || top(kabS[kab]);
        if (!sbm) return err('SBM wajib diisi (belum ada KDKMP lain di kab/kota ini)');
        info = sbmInfo[sbm]!;
      }
      // 4. koordinat & lain-lain
      let las = str(r['Latitude'] || '').trim();
      let los = str(r['Longitude'] || '').trim();
      if (las && !los && /,/.test(las)) {
        const pp = las.split(/\s*,\s*/);
        las = pp[0]!;
        los = pp[1] ?? '';
      }
      const la = las === '' ? null : Number(las.replace(',', '.'));
      const lo = los === '' ? null : Number(los.replace(',', '.'));
      if (
        (la !== null && !(la >= -11.5 && la <= 6.5)) ||
        (lo !== null && !(lo >= 94 && lo <= 141.5)) ||
        (la === null) !== (lo === null)
      )
        return err('Koordinat tidak valid (Latitude −11…6, Longitude 94…141, isi keduanya)');
      const hp = str(r['No HP'] || '')
        .replace(/\D/g, '')
        .replace(/^0/, '62');
      const pr = /^(ya|y|1|true)$/i.test(str(r['Prioritas 2026'] || '').trim());
      o.aksi = 'Tambah';
      seenDesa[kd] = o.baris;
      o.pesan = kd + ' • ' + dsn[1] + ', ' + KEC[kec] + ', ' + KAB[kab] + ' • ' + sbm + (pr ? ' • prioritas 2026' : '');
      if (byDesa[kd]) o.warn = 'Desa ini sudah punya KDKMP: ' + byDesa[kd]!.join('; ');
      if (la !== null && lo !== null) {
        let near: [number, (typeof pts)[number]] | null = null;
        pts.forEach((p) => {
          const d = haversine(la, lo, p[0], p[1]);
          if (d < 200 && (!near || d < near[0])) near = [d, p];
        });
        if (near) {
          const nn = near as [number, (typeof pts)[number]];
          o.warn =
            (o.warn ? o.warn + ' • ' : '') + 'Berjarak ' + Math.round(nn[0]) + ' m dari ' + nn[1][2] + ' ' + nn[1][3];
        }
      }
      const val: Obj = {
        'NIK Koperasi': nik, 'Nama Koperasi': o.nama, 'Kode Desa': kd, Provinsi: PROV[prov] || '', 'Kab/Kota': KAB[kab] || '',
        Kecamatan: KEC[kec] || '', 'Desa/Kel': dsn[1], 'Status Wilayah': 'Sesuai (kode & nama)',
        'Wilayah Asal': 'Ditambahkan via aplikasi ' + ts.substring(0, 10), Alamat: str(r['Alamat'] || '').trim(),
        Latitude: la === null ? '' : la, Longitude: lo === null ? '' : lo, 'Status Koordinat': la === null ? '' : 'OK',
        Regional: info.reg, SAM: info.sam, SBM: sbm, 'Nama Manajer': str(r['Nama Manajer'] || '').trim(), 'No HP': hp,
        Email: str(r['Email'] || '').trim(), 'Kode Pos': KP[kd] || '', 'Prioritas 2026': pr ? 'Ya' : '',
        'Status Prioritas': pr ? str(r['Status Prioritas'] || '').trim() : '', 'PIC Agrinas': str(r['PIC Agrinas'] || '').trim(),
        Kodim: str(r['Kodim'] || '').trim(), 'Update Terakhir': ts, 'Diupdate Oleh': who,
      }; // prettier-ignore
      add.push({ o, val });
      byNik[nik] = '(baris ' + o.baris + ')';
      byNama[lokNama(o.nama) + '|' + kab] = '(baris ' + o.baris + ')';
      if (la !== null && lo !== null) pts.push([la, lo, '(baris ' + o.baris + ')', o.nama]);
      res.push(o);
    });
    const sum: Record<string, number> = {
      total: res.length,
      tambah: add.length,
      ubah: 0,
      sama: 0,
      lewati: 0,
      error: 0,
      peringatan: 0,
    };
    res.forEach((o) => {
      if (o.aksi === 'Lewati') sum.lewati!++;
      if (o.aksi === 'Error') sum.error!++;
      if (o.warn) sum.peringatan!++;
    });
    const out: Record<string, unknown> = { commit: !!commit, summary: sum, rows: res };
    const newId = (k: number) => 'KDK' + ('0000' + (maxN + k + 1)).slice(-5);
    if (!commit || !add.length) {
      add.forEach((a, k) => (a.o.id = newId(k) + ' (rencana)'));
      return out;
    }
    for (let k = 0; k < add.length; k++) {
      const a = add[k]!;
      a.o.id = newId(k);
      const row: Obj = { ID: a.o.id };
      LOK_COLS.forEach((cc) => cc !== 'ID' && a.val[cc] !== undefined && (row[cc] = a.val[cc]));
      await appendRow(c.db, KDKMP, row);
    }
    const ids = add.map((a) => a.o.id);
    out.idx = await idxRefreshIds(c, ids);
    out.ids = ids;
    await audit(c, u.Email, u.Nama, 'TAMBAH LOKASI', ids.join(', ').substring(0, 400), add.length + ' lokasi baru');
    return out;
  };
  const r = commit ? await c0.locked(run) : await run(c0);
  if (commit) c0.memo.clear();
  return r;
}

/* ------------------------------------------------------------------ */
/*  Monitor gerai belum operasional — siklus cek ulang & notifikasi    */
/* ------------------------------------------------------------------ */
/** 08.2: lokasi dengan status gerai selain Operasional, sudah pernah disurvey, dan lewat siklus cek (NEED UPDATE) */
const CEK_ST: Record<number, string> = {
  0: 'Belum dicek',
  2: 'Belum Operasional',
  3: 'Tutup Sementara',
  4: 'Tidak Ditemukan',
};

/** cekUlangDue_ (Code.gs 08.2) */
export function cekUlangDue(rows: IdxRow[], cf: { hari: number }, hariIni: string) {
  const out: { r: IdxRow; hari: number | null }[] = [];
  rows.forEach((r) => {
    // NEED UPDATE hanya untuk Belum Operasional / Tutup Sementara / Tidak Ditemukan; Operasional keluar, "Belum dicek" = belum disurvey
    if (!((r[10] as number) > 1)) return;
    const h = hariSejak(str(r[26] || ''), hariIni);
    if (h === null || h > cf.hari) out.push({ r, hari: h });
  });
  out.sort((a, b) => (b.hari === null ? 1e9 : b.hari) - (a.hari === null ? 1e9 : a.hari));
  return out;
}

/** setCekUlang_ (Code.gs:2440). Jadwal email kini oleh Cloud Scheduler (job notif-cek-ulang tiap 07.00 WIB) */
export async function setCekUlang(c: Ctx, o0: unknown, u: LUser) {
  const o = (o0 && typeof o0 === 'object' ? o0 : {}) as Obj;
  const hari = Math.round(Number(o.hari));
  if (!(hari >= 1 && hari <= 60)) fail('Siklus cek harus 1–60 hari.');
  const email = /^(harian|mingguan)$/.test(str(o.email)) ? str(o.email) : 'off';
  await cfgSet(
    c,
    'CEK_ULANG_HARI',
    String(hari),
    'Gerai dengan status selain Operasional (sudah disurvey) ditandai NEED UPDATE bila belum dicek ulang lebih dari N hari',
  );
  await cfgSet(
    c,
    'CEK_ULANG_FOTO',
    o.foto ? 'Ya' : 'Tidak',
    'Ya = tanda NEED UPDATE hanya hilang bila survey ulang menyertakan foto baru',
  );
  await cfgSet(
    c,
    'CEK_ULANG_EMAIL',
    email,
    'off / harian / mingguan (Senin) — email daftar NEED UPDATE ke PIC, pukul 07.00',
  );
  await audit(
    c,
    u.Email,
    u.Nama,
    'ATUR CEK ULANG',
    '',
    'siklus ' + hari + ' hari, foto ' + (o.foto ? 'wajib' : 'opsional') + ', email ' + email,
  );
  return cekUlangCfg(c);
}

/** notifCekUlang (Code.gs:2457): job harian 07.00 WIB */
export async function notifCekUlang(c: Ctx) {
  const cf = await cekUlangCfg(c);
  if (cf.email === 'off') return 'nonaktif';
  const wib = new Date(c.clock.now().getTime() + 7 * 3600e3);
  if (cf.email === 'mingguan' && wib.getUTCDay() !== 1) return 'bukan hari Senin';
  return kirimNotifCek(c, {}, 'sistem');
}

/** kirimNotifCek_ (Code.gs:2464). opt.hanya = email tertentu */
export async function kirimNotifCek(c: Ctx, opt: { hanya?: string }, pemanggil: string) {
  const cf = await cekUlangCfg(c);
  const hariIni = now(c).substring(0, 10);
  const due = cekUlangDue(await currentIndex(c), cf, hariIni);
  const users = await usersMap(c);
  const url = c.env.APP_ORIGIN;
  const lbl = (d: { hari: number | null }) => (d.hari === null ? 'belum pernah' : d.hari + ' hari');
  const th = 'style="background:#0B2545;color:#fff;padding:6px 8px;text-align:left;font-size:12px"';
  const td = 'style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:12px"';
  let kirim = 0;
  let lewati = 0;
  for (const em of Object.keys(users)) {
    const u = users[em];
    if (!u || u.Status !== 'Aktif' || u.Role === 'Agen' || u.Role === 'Manager' || !em) continue;
    if (opt.hanya && em !== str(opt.hanya).toLowerCase()) continue;
    const L: typeof due = [];
    for (const d of due) if (await inScope(c, u, str(d.r[7]), str(d.r[8]), str(d.r[0]))) L.push(d);
    if (!L.length) continue;
    const perSbm: Record<string, number> = {};
    L.forEach((d) => {
      const k = str(d.r[8] || '') || '(tanpa SBM)';
      perSbm[k] = (perSbm[k] ?? 0) + 1;
    });
    const rekap = Object.keys(perSbm).sort((a, b) => perSbm[b]! - perSbm[a]!);
    let html =
      '<div style="font-family:Arial,sans-serif;color:#1F2933;max-width:720px">' +
      '<h2 style="color:#0B2545;margin:0 0 6px">⚠ ' + L.length + ' gerai belum operasional perlu survey ulang</h2>' +
      '<p style="margin:0 0 12px">Halo ' + esc(u.Nama || em) + ', lokasi berikut belum dicek ulang lebih dari <b>' + cf.hari + ' hari</b> (status NEED UPDATE). ' +
      'Mohon lakukan survey ulang, unggah foto terbaru' + (cf.foto ? ' (wajib agar tanda hilang)' : '') + ', dan perbarui status gerai di tracker.</p>'; // prettier-ignore
    if (rekap.length > 1)
      html +=
        '<table style="border-collapse:collapse;margin-bottom:14px"><tr><th ' + th + '>SBM</th><th ' + th + '>Perlu update</th></tr>' +
        rekap.slice(0, 40).map((k) => '<tr><td ' + td + '>' + esc(k) + '</td><td ' + td + '><b>' + perSbm[k] + '</b></td></tr>').join('') +
        '</table>'; // prettier-ignore
    const maks = u.Role === 'Pusat' ? 30 : 150;
    html +=
      '<table style="border-collapse:collapse;width:100%"><tr><th ' + th + '>ID</th><th ' + th + '>KDKMP</th><th ' + th + '>Desa</th><th ' + th +
      '>Status</th><th ' + th + '>SBM</th><th ' + th + '>Cek terakhir</th><th ' + th + '>Belum dicek</th></tr>' +
      L.slice(0, maks).map((d) =>
        '<tr><td ' + td + '>' + esc(d.r[0]) + '</td><td ' + td + '>' + esc(d.r[1]) + '</td><td ' + td + '>' + esc(d.r[3]) + '</td><td ' + td + '>' +
        CEK_ST[d.r[10] as number] + '</td><td ' + td + '>' + esc(d.r[8]) + '</td><td ' + td + '>' + esc(d.r[26] || '-') +
        '</td><td style="padding:5px 8px;border-bottom:1px solid #E5E7EB;font-size:12px;color:#C00000"><b>' + lbl(d) + '</b></td></tr>',
      ).join('') + '</table>' +
      (L.length > maks ? '<p style="font-size:12px;color:#6B7785">… dan ' + (L.length - maks) +
        ' lokasi lain — lihat lengkap di tracker (Dashboard › Monitor gerai belum operasional / tutup sementara).</p>' : '') +
      (url ? '<p style="margin:16px 0"><a href="' + esc(url) + '" style="background:#0B2545;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Buka Tracker KDKMP</a></p>' : '') +
      '<p style="font-size:11px;color:#6B7785">Email otomatis Tracker KDKMP (' + (cf.email === 'harian' ? 'harian' : 'tiap Senin') +
      ', 07.00 WIB). Aturan: gerai dengan status selain Operasional dicek ulang minimal tiap ' + cf.hari + ' hari.</p></div>'; // prettier-ignore
    try {
      await c.outbox.enqueueAndTrySend(
        'notif-cek-ulang',
        em,
        '[Tracker KDKMP] ' + L.length + ' gerai belum operasional perlu survey ulang',
        html,
        'Tracker KDKMP',
      );
      kirim++;
    } catch (e) {
      lewati++;
      c.log.warn({ err: (e as Error).message }, 'notif cek ulang gagal diantrikan');
    }
  }
  await audit(
    c,
    pemanggil,
    'Sistem',
    'NOTIF CEK ULANG',
    '',
    kirim + ' email, ' + due.length + ' lokasi NEED UPDATE' + (lewati ? ', ' + lewati + ' dilewati (kuota/galat)' : ''),
  );
  return { terkirim: kirim, lokasiDue: due.length, dilewati: lewati, hari: cf.hari };
}

/* ------------------------------------------------------------------ */
/*  Unduh data survey lengkap                                          */
/* ------------------------------------------------------------------ */
/** surveyExport_ (Code.gs:511) */
export async function surveyExport(c: Ctx, ids: unknown, u: LUser) {
  const form = FORMS_DATA.FORMS.cek!;
  let want: Record<string, 1> | null = null;
  if (Array.isArray(ids) && ids.length) {
    want = {};
    ids.forEach((x) => (want![str(x)] = 1));
  }
  const cols: string[] = [];
  const keys: string[][] = [];
  form.sections.forEach((s) => {
    const no = (/^(\d+)/.exec(str(s.title)) ?? [])[1] ?? '';
    s.fields.forEach((f) => {
      if (f.type === 'info' || f.type === 'auto') return;
      const lbl =
        (no ? no + '. ' : '') +
        str(f.label || f.key)
          .replace(/\s+/g, ' ')
          .trim();
      if (f.type === 'gps') {
        keys.push([f.key, 'lat'], [f.key, 'lng'], [f.key, 'acc']);
        cols.push(lbl + ' — latitude', lbl + ' — longitude', lbl + ' — akurasi (m)');
        return;
      }
      if (f.type === 'agen') {
        keys.push([f.key, 'soldto'], [f.key, 'nama']);
        cols.push(lbl + ' — SoldTo', lbl + ' — nama');
        return;
      }
      if (f.type === 'file') {
        keys.push([f.key, 'n']);
        cols.push(lbl + ' — jumlah file');
        return;
      }
      if (f.type === 'checks' && (f.options ?? []).length) {
        keys.push([f.key, 'all']);
        cols.push(lbl);
        f.options!.forEach((op) => {
          keys.push([f.key, 'opt', op]);
          cols.push(lbl + ' » ' + op);
        });
        return;
      }
      keys.push([f.key]);
      cols.push(lbl);
      if (f.reasons) {
        keys.push([f.key + '_alasan']);
        cols.push(lbl + ' — alasan');
      }
    });
  });
  (form.derived ?? []).forEach((k) => {
    keys.push(['__derived', k]);
    cols.push(k === 'tindak_lanjut' ? 'Tindak lanjut (otomatis)' : k);
  });
  const mc = ['ID', 'Nama Koperasi', 'NIK Koperasi', 'Regional', 'SAM', 'SBM', 'Provinsi', 'Kab/Kota', 'Kecamatan', 'Desa/Kel', 'Kode Desa', 'Prioritas 2026', 'Status Prioritas']; // prettier-ignore
  const loc: Record<string, string[]> = {};
  for (const r of await readSheet(c.db, KDKMP)) {
    const id = str(r.ID || '').trim();
    if (!id || (want && !want[id])) continue;
    if (!(await inScope(c, u, str(r.SAM), str(r.SBM), id))) continue;
    loc[id] = mc.map((k) => str(r[k] ?? ''));
  }
  const head = mc
    .map((k) => (k === 'NIK Koperasi' ? 'Kode KDKMP' : k === 'Prioritas 2026' ? 'Target Prioritas 2026' : k))
    .concat(['Tgl pengecekan', 'Petugas', 'Jenis simpan', 'Jumlah pengecekan'])
    .concat(cols);
  interface Rec {
    ts: string;
    pet: string;
    a: Obj;
    parsial: boolean;
  }
  const last: Record<string, Rec> = {};
  const cnt: Record<string, number> = {};
  const all: [string, Rec][] = [];
  for (const r of await readSheet(c.db, LOG_PENGECEKAN, { headers: ['Timestamp', 'ID', 'Petugas', 'JSON'] })) {
    const rid = str(r.ID || '');
    if (!loc[rid]) continue;
    let a: Obj;
    try {
      a = JSON.parse(str(r.JSON || '') || '{}') as Obj;
    } catch {
      a = {};
    }
    const rec: Rec = { ts: str(r.Timestamp), pet: str(r.Petugas), a, parsial: a._parsial === true };
    cnt[rid] = (cnt[rid] ?? 0) + 1;
    if (!last[rid] || !rec.parsial || last[rid].parsial) last[rid] = rec;
    all.push([rid, rec]);
  }
  const tl = (form.derived ?? []).includes('tindak_lanjut');
  const line = (id: string, rec: Rec) => {
    const a = rec.a;
    const out: unknown[] = loc[id]!.concat([rec.ts, rec.pet, rec.parsial ? 'Agen saja' : 'Lengkap']);
    out.push(cnt[id] ?? 0);
    keys.forEach((k) => {
      if (k[0] === '__derived') {
        out.push(tl && k[1] === 'tindak_lanjut' ? tindakLanjut(a).join('; ') : '');
        return;
      }
      const v = a[k[0]!];
      const vo = v as Record<string, unknown> | null | undefined;
      if (k[1] === 'lat' || k[1] === 'lng' || k[1] === 'acc') {
        out.push(vo && vo[k[1]] != null ? (k[1] === 'acc' ? Math.round(Number(vo.acc)) : vo[k[1]]) : '');
        return;
      }
      if (k[1] === 'soldto' || k[1] === 'nama') {
        out.push(vo && vo[k[1]] ? str(vo[k[1]]) : '');
        return;
      }
      if (k[1] === 'n') return void out.push(Array.isArray(v) ? v.length : '');
      if (k[1] === 'all') return void out.push(Array.isArray(v) ? v.join('; ') : '');
      if (k[1] === 'opt') return void out.push(Array.isArray(v) ? (v.includes(k[2]) ? 'Ya' : 'Tidak') : '');
      if (v === undefined || v === null) return void out.push('');
      if (typeof v === 'boolean') return void out.push(v ? 'Ya' : 'Tidak');
      if (k[0] === 'status_outlet') return void out.push(FORMS_DATA.OL_LBL[str(v)] || str(v));
      out.push(Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : str(v));
    });
    return out;
  };
  const rows = Object.keys(last)
    .sort()
    .map((id) => line(id, last[id]!));
  const hist = all.length <= 30000 ? all.map((x) => line(x[0], x[1])) : null;
  const belum = Object.keys(loc).filter((id) => !last[id]).length;
  return { head, rows, hist, belum, nLokasi: Object.keys(loc).length };
}
