/**
 * Form pengecekan lokasi: submitForm_, flatten_, outletSyaratKurang_, lookupDesa_ (Code.gs:617–830, 2258–2270)
 * Kolom datar Log_Pengecekan disimpan di kolom `kolom` (json) dengan urutan header lama.
 */
import { sql } from 'kysely';
import { appendRows, readSheet, updateRow } from '../../legacy/book.js';
import { str, tgl10 } from '../../legacy/gas.js';
import { KDKMP, LAMPIRAN, WIL_DESA, WIL_KAB, WIL_KEC, WIL_KODEPOS, WIL_PROV } from '../../legacy/sheets.js';
import { FORMS_DATA } from '../../domain/legacy/forms.data.js';
import type { FieldDef, FormDef } from '../../domain/legacy/forms.types.js';
import { audit } from '../core/data.js';
import { fail, now, type Ctx, type LUser } from '../core/ctx.js';
import { logAgen, type Obj } from '../trx/trx.util.js';
import { idxOf } from '../lokasi/index.service.js';
import { cekUlangCfg } from '../lokasi/lokasi.service.js';

export const allFields = (form: FormDef): FieldDef[] => form.sections.flatMap((s) => s.fields);
const optionCount = (form: FormDef, key: string) => {
  const f = allFields(form).find((x) => x.key === key);
  return f && f.options ? f.options.length : 1;
};

/** tindakLanjut (Forms.gs:127) */
export function tindakLanjut(a: Obj): string[] {
  const out: string[] = [];
  FORMS_DATA.TINDAK_RULES.forEach((r) => {
    const hit =
      r[0] === 'dokumen' ? Array.isArray(a.dokumen) && !(a.dokumen as unknown[]).includes(r[1]) : a[r[0]] === r[1];
    if (hit && !out.includes(r[2])) out.push(r[2]);
  });
  return out;
}

/** kolom log form (ensureLogSheet_): urutan header */
export function logKeys(form: FormDef): string[] {
  const keys: string[] = [];
  allFields(form).forEach((f) => {
    if (f.type === 'info' || f.type === 'auto') return;
    keys.push(f.key);
    if (f.reasons) keys.push(f.key + '_alasan');
  });
  (form.derived || []).forEach((k) => keys.push(k));
  return keys;
}

/** flatten_ (Code.gs:755) */
export function flatten(form: FormDef, a: Obj): Record<string, string> {
  const o: Record<string, string> = {};
  allFields(form).forEach((f) => {
    if (f.type === 'info' || f.type === 'auto') return;
    const v = a[f.key];
    if (f.reasons) {
      const r = a[f.key + '_alasan'];
      o[f.key + '_alasan'] = Array.isArray(r) ? r.join('; ') : '';
    }
    if (v === undefined || v === null) return void (o[f.key] = '');
    if (f.type === 'check') o[f.key] = v ? 'Ya' : 'Tidak';
    else if (f.type === 'checks') o[f.key] = ((v as unknown[]) || []).join('; ');
    else if (f.type === 'file') o[f.key] = ((v as Obj[]) || []).map((x) => str(x.url)).join('\n');
    else if (f.type === 'agen') {
      const g = v as Obj;
      o[f.key] = g && g.soldto ? str(g.soldto) + ' - ' + str(g.nama) : '';
    } else if (f.type === 'gps') {
      const g = v as Obj;
      o[f.key] =
        g && g.lat ? str(g.lat) + ',' + str(g.lng) + (g.acc ? ' (±' + Math.round(Number(g.acc)) + ' m)' : '') : '';
    } else o[f.key] = str(v);
  });
  if (form.derived && form.derived.includes('tindak_lanjut')) o.tindak_lanjut = tindakLanjut(a).join('; ');
  return o;
}

const OUTLET_MAP_OPT = 'Outlet terdaftar di MAP & akun aktif';
/** outletSyaratKurang_ (Code.gs:2262) */
export function outletSyaratKurang(a: Obj | null, regTercatat: string): string[] {
  const k: string[] = [];
  if (!a || a.status_gerai === 'Tidak Ditemukan' || a.status_outlet !== 'Sudah Operasional') return k;
  if (!((a.cek_outlet as unknown[]) || []).includes(OUTLET_MAP_OPT)) k.push('outlet belum dicentang terdaftar di MAP');
  const reg = regTercatat || (a.ddms_status === 'Sudah terdaftar' ? str(a.ddms_noreg || '').trim() : '');
  if (!reg) k.push('nomor registrasi DDMS belum diisi (Bagian 5: Sudah terdaftar + nomor)');
  return k;
}

/** lookupDesa_ (Code.gs:805) */
export async function lookupDesa(c: Ctx, kode: unknown) {
  const d = (await readSheet(c.db, WIL_DESA, { where: sql`kode = ${str(kode)}`, limit: 1 }))[0];
  if (!d) return null;
  const kec = str(d.kode_kec);
  const kab = kec.substring(0, 5);
  const prov = kec.substring(0, 2);
  const nm = async (def: typeof WIL_KEC, k: string) =>
    str((await readSheet(c.db, def, { where: sql`kode = ${k}`, limit: 1 }))[0]?.nama ?? '');
  const kp = (await readSheet(c.db, WIL_KODEPOS, { where: sql`kode_desa = ${str(d.kode)}`, limit: 1 }))[0];
  return {
    kode: str(d.kode),
    desa: str(d.nama),
    kec: await nm(WIL_KEC, kec),
    kab: await nm(WIL_KAB, kab),
    prov: await nm(WIL_PROV, prov),
    kodepos: kp ? str(kp.kode_pos) : '',
  };
}

/** submitForm_ (Code.gs:617) */
export async function submitForm(c: Ctx, formId: unknown, id0: unknown, answers0: unknown, u: LUser) {
  const form = FORMS_DATA.FORMS[str(formId)];
  if (!form) fail('Form tidak dikenal: ' + str(formId));
  const id = str(id0);
  const answers = (answers0 && typeof answers0 === 'object' ? answers0 : {}) as Obj;
  const petugas = u.Nama;
  return c.locked(async (t) => {
    const rv0 = (await readSheet(t.db, KDKMP, { where: sql`id = ${id}`, limit: 1 }))[0];
    if (!rv0) fail('ID tidak ditemukan: ' + id);
    const rv: Obj = { ...rv0 };
    const email = u.Email;
    const ts = now(t);
    const who = petugas || email || '-';
    const parsial = formId === 'cek' && answers._parsial === true;
    if (parsial && !(answers.agen_utama && (answers.agen_utama as Obj).soldto))
      fail('Simpan agen saja: agen penyalur belum dipilih.');
    if (formId === 'cek' && !parsial) {
      const kurang = outletSyaratKurang(answers, str(rv['DDMS No Registrasi']).trim());
      if (kurang.length)
        fail('Status penyaluran "Sudah Penyaluran" belum bisa disimpan: ' + kurang.join(' dan ') + '.');
    }
    // 1. log jawaban
    const flat = flatten(form, answers);
    const kolom: Record<string, string> = {};
    logKeys(form).forEach((k) => (kolom[k] = flat[k] === undefined ? '' : flat[k]));
    await sql`INSERT INTO log_pengecekan (timestamp, kdkmp_id, nama_koperasi, kode_desa, petugas, email, json, kolom)
      VALUES (${ts + ' +07'}, ${id}, ${str(rv['Nama Koperasi'])}, ${str(rv['Kode Desa'])}, ${who}, ${email}, ${JSON.stringify(answers)}, ${JSON.stringify(kolom)})`.execute(
      t.db,
    );
    // 2. lampiran
    const files: Obj[] = [];
    allFields(form).forEach((f) => {
      const arr = answers[f.key] as Obj[] | undefined;
      if (f.type === 'file' && arr && arr.length)
        arr.forEach((x) =>
          files.push({
            Timestamp: ts,
            ID: id,
            Form: formId,
            Field: f.key,
            'Nama File': x.name,
            'File ID': x.fileId,
            URL: x.url,
            Mime: x.mime,
            Petugas: who,
          }),
        );
    });
    if (files.length) await appendRows(t.db, LAMPIRAN, files);
    // 3. ringkasan master
    const set = (k: string, val: unknown) => {
      if (k in rv) rv[k] = val;
    };
    const a = answers;
    if (parsial) {
      const stG = str(a.status_gerai || str(rv['Operasional Status'])).trim();
      if (stG === 'Tidak Ditemukan') fail('Gerai berstatus "Tidak Ditemukan" — agen tidak bisa ditetapkan.');
      const ap = a.agen_utama as Obj;
      const sp0 = str(rv['Agen SoldTo']).trim();
      const np0 = str(rv['Agen Nama']).trim();
      if (str(ap.soldto).trim() !== sp0) {
        if (sp0 || np0) {
          set('Agen Sebelumnya', (sp0 ? sp0 + ' - ' : '') + np0);
          set('Agen Diubah', ts);
        }
        await logAgen(t, [
          [
            ts,
            id,
            str(rv['Nama Koperasi']),
            str(rv['SBM']),
            sp0,
            np0,
            str(ap.soldto),
            str(ap.nama || ''),
            'Form pengecekan (agen saja)',
            sp0 || np0 ? 'Pergantian agen' : 'Penugasan awal',
            who,
          ],
        ]);
      }
      set('Agen SoldTo', str(ap.soldto));
      set('Agen Nama', ap.nama || '');
      set('Agen Cocok Master', 'Dipilih dari master (aplikasi)');
      const agS0 = str(rv['Agen Status']).trim();
      if (str(ap.soldto).trim() !== sp0 || !/^(Siap Kirim|Sudah Kirim Perdana)$/.test(agS0))
        set('Agen Status', stG === 'Operasional' ? 'Ditugaskan' : 'Rencana');
    } else if (formId === 'cek') {
      set('Survey Status', 'Selesai');
      set('Survey Hasil', a.kesimpulan || '');
      set('Survey Tgl', a.tgl || ts.substring(0, 10));
      if (a.pic_sesuai === false) {
        if (a.pic_nama) set('Nama Manajer', a.pic_nama);
        if (a.pic_hp) set('No HP', str(a.pic_hp));
        if (a.pic_email) set('Email', str(a.pic_email).trim());
      }
      if (a.ddms_ktp && /^\d{16}$/.test(str(a.ddms_ktp).trim())) set('No KTP Manajer', str(a.ddms_ktp).trim());
      const regKunci = u.Role !== 'Pusat' && str(rv['DDMS No Registrasi'] || '').trim();
      if (
        /^(Operasional|Belum Operasional|Tutup Sementara)$/.test(str(a.status_gerai || '')) &&
        a.ddms_status &&
        !regKunci
      ) {
        set('DDMS Status', a.ddms_status);
        set('DDMS No Registrasi', a.ddms_status === 'Sudah terdaftar' ? str(a.ddms_noreg || '').trim() : '');
        set('DDMS Tgl Registrasi', a.ddms_status === 'Sudah terdaftar' ? str(a.ddms_tglreg || '') : '');
      }
      if (a.alamat_sesuai === false && a.alamat_koreksi) set('Alamat', a.alamat_koreksi);
      const gps = a.gps as Obj | undefined;
      if (gps && gps.lat) {
        set('Lat Survey', str(gps.lat));
        set('Lng Survey', str(gps.lng));
        set('Status Koordinat', gps.manual ? 'Koreksi manual saat survey' : 'GPS survey');
      }
      if (a.wil_sesuai === false && a.wil_koreksi) {
        const w = await lookupDesa(t, a.wil_koreksi);
        if (w) {
          set('Kode Desa', w.kode);
          set('Provinsi', w.prov);
          set('Kab/Kota', w.kab);
          set('Kecamatan', w.kec);
          set('Desa/Kel', w.desa);
          set('Kode Pos', w.kodepos);
          set('Status Wilayah', 'Dikoreksi (survey lapangan)');
        }
      }
      const adaFotoBaru = files.some((f) => /^image\//.test(str(f.Mime)));
      if (a.status_gerai) {
        const cekLama = str(rv['Cek Status Tgl']).trim()
          ? str(rv['Cek Status Tgl']).trim()
          : tgl10(rv['Operasional Tgl']) || tgl10(rv['Survey Tgl']) || '-'; // 08.2: bukan Update Terakhir — perubahan data biasa bukan cek status
        set('Operasional Status', a.status_gerai);
        set('Operasional Tgl', a.tgl || '');
        // 08.2: status gerai selain Operasional → tanggal cek direset hanya bila survey lapangan menyertakan foto baru
        if (str(a.status_gerai) === 'Operasional' || !(await cekUlangCfg(t)).foto || adaFotoBaru) {
          const hariIni = ts.substring(0, 10);
          const tg = str(a.tgl || '').substring(0, 10);
          set('Cek Status Tgl', /^\d{4}-\d{2}-\d{2}$/.test(tg) && tg <= hariIni ? tg : hariIni);
        } else set('Cek Status Tgl', cekLama === '-' ? '' : cekLama);
      } else if (adaFotoBaru) {
        const hi = ts.substring(0, 10);
        const tg2 = str(a.tgl || '').substring(0, 10);
        set('Cek Status Tgl', /^\d{4}-\d{2}-\d{2}$/.test(tg2) && tg2 <= hi ? tg2 : hi);
      }
      const au = (a.agen_utama || {}) as Obj;
      const stA = str(a.status_gerai || str(rv['Operasional Status'])).trim();
      if (au.soldto && stA !== 'Tidak Ditemukan') {
        const s0 = str(rv['Agen SoldTo']).trim();
        const n0 = str(rv['Agen Nama']).trim();
        if (str(au.soldto).trim() !== s0) {
          if (s0 || n0) {
            set('Agen Sebelumnya', (s0 ? s0 + ' - ' : '') + n0);
            set('Agen Diubah', ts);
          }
          await logAgen(t, [
            [
              ts,
              id,
              str(rv['Nama Koperasi']),
              str(rv['SBM']),
              s0,
              n0,
              str(au.soldto),
              str(au.nama || ''),
              'Form pengecekan',
              s0 || n0 ? 'Pergantian agen' : 'Penugasan awal',
              who,
            ],
          ]);
        }
        set('Agen SoldTo', au.soldto);
        set('Agen Nama', au.nama || '');
        set('Agen Cocok Master', 'Dipilih dari master (aplikasi)');
        const agS1 = str(rv['Agen Status']).trim();
        if (str(au.soldto).trim() !== s0 || !/^(Siap Kirim|Sudah Kirim Perdana)$/.test(agS1))
          set('Agen Status', stA === 'Operasional' ? 'Ditugaskan' : 'Rencana');
      }
      if (a.status_gerai === 'Tidak Ditemukan') set('Outlet Status', '');
      else if (a.status_gerai === 'Operasional' || a.status_outlet || ((a.cek_outlet as unknown[]) || []).length) {
        const c1 = ((a.cek_outlet as unknown[]) || []).length;
        const t1 = optionCount(form, 'cek_outlet');
        set('Agen Kesiapan %', String(Math.round((100 * c1) / t1)));
        if (a.status_outlet || a.status_gerai === 'Operasional') {
          set('Outlet Status', a.status_outlet || '');
          set('Outlet Tgl', a.tgl_operasi || '');
        }
        set('Outlet Kesiapan %', String(Math.round((100 * c1) / t1)));
      }
    }
    set('Jml Lampiran', String((Number(rv['Jml Lampiran']) || 0) + files.length));
    set('Update Terakhir', ts);
    set('Diupdate Oleh', who);
    const upd: Obj = {};
    KDKMP.cols.forEach(({ h }) => {
      if (rv[h] !== rv0[h]) upd[h] = rv[h];
    });
    await updateRow(t.db, KDKMP, rv0._row, upd);
    await audit(t, email, who, 'SUBMIT ' + str(formId), id, files.length + ' lampiran');
    const after = (await readSheet(t.db, KDKMP, { where: sql`id = ${id}`, limit: 1 }))[0]!;
    t.memo.clear();
    return { row: (await idxOf(t, [after]))[0], ts };
  });
}
