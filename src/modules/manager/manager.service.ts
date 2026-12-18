/** Halaman Manager KDKMP: mgrHome_, mgrSubmit_ (Auth.gs:836–882) */
import { sql } from 'kysely';
import { appendRow, appendRows, readSheet, updateRow } from '../../legacy/book.js';
import { hariSejak, str, tgl10 } from '../../legacy/gas.js';
import { KDKMP, LAMPIRAN, LOG_STATUS_MANAGER } from '../../legacy/sheets.js';
import { audit } from '../core/data.js';
import { fail, now, type Ctx, type LUser } from '../core/ctx.js';
import { inScope, mgrIds } from '../core/scope.js';
import { verifyUpload } from '../files/files.service.js';
import { cekUlangCfg } from '../lokasi/lokasi.service.js';

export const MGR_STATUS = ['Operasional', 'Belum Operasional', 'Tutup Sementara'];

export async function mgrHome(c: Ctx, u: LUser) {
  const ids = mgrIds(u.Cakupan);
  const hari = now(c).substring(0, 10);
  const cf = await cekUlangCfg(c);
  const out: unknown[] = [];
  for (const id of ids) {
    const m = await readSheet(c.db, KDKMP, { where: sql`id = ${id}`, limit: 1 });
    const r = m[0];
    if (!r) continue;
    const g = (k: string) => str(r[k]).trim();
    const ck = g('Cek Status Tgl')
      ? tgl10(r['Cek Status Tgl'])
      : tgl10(r['Operasional Tgl']) || tgl10(r['Survey Tgl']) || '';
    const st = g('Operasional Status');
    const h = ck ? hariSejak(ck, hari) : null;
    const lv = await readSheet(c.db, LOG_STATUS_MANAGER, { where: sql`kdkmp_id = ${id}` });
    out.push({
      id,
      nama: g('Nama Koperasi'),
      desa: g('Desa/Kel'),
      kec: g('Kecamatan'),
      kab: g('Kab/Kota'),
      prov: g('Provinsi'),
      sbm: g('SBM'),
      agen: g('Agen Nama'),
      status: st || 'Belum dicek',
      statusTgl: tgl10(r['Operasional Tgl']) || '',
      cekTgl: ck,
      hari: h,
      perlu: (/^(Belum Operasional|Tutup Sementara)$/.test(st) && (h === null || h > cf.hari)) || !st,
      riwayat: lv
        .slice(-5)
        .reverse()
        .map((x) => ({
          ts: str(x.Timestamp),
          st: str(x['Status Baru']),
          tgl: str(x['Tgl Kondisi']),
          cat: str(x.Catatan),
          foto: str(x.Foto || '')
            .split('\n')
            .filter(Boolean).length,
          oleh: str(x.Oleh),
        })),
    });
  }
  return { lokasi: out, siklus: cf.hari, fotoWajib: true, hariIni: hari };
}

export async function mgrSubmit(c: Ctx, u: LUser, id: string, a0: unknown) {
  const a = (a0 && typeof a0 === 'object' ? a0 : {}) as Record<string, unknown>;
  if (!(await inScope(c, u, '', '', id))) fail('KDKMP ini bukan cakupan akun Anda.');
  const st = str(a.status || '').trim();
  const hari = now(c).substring(0, 10);
  const tg = str(a.tgl || '').substring(0, 10);
  const cat = str(a.catatan || '')
    .trim()
    .substring(0, 1000);
  if (!MGR_STATUS.includes(st)) fail('Pilih status gerai: ' + MGR_STATUS.join(' / ') + '.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tg) || tg > hari)
    fail('Tanggal kondisi tidak valid (tidak boleh melewati hari ini).');
  if (hariSejak(tg, hari)! > 30) fail('Tanggal kondisi maksimal 30 hari ke belakang.');
  if (st === 'Tutup Sementara' && !cat) fail('Isi catatan alasan gerai tutup sementara.');
  const foto = (Array.isArray(a.foto) ? (a.foto as Record<string, unknown>[]) : []).slice(0, 5);
  if (!foto.length) fail('Lampirkan minimal 1 foto gerai terbaru.');
  for (const f of foto)
    if (!f || !f.fileId || !/^image\//.test(str(f.mime || '')) || !(await verifyUpload(c, str(f.fileId), id)))
      fail('Foto belum terunggah dengan benar — hapus lalu pilih ulang fotonya.');
  await c.locked(async (t) => {
    const m = await readSheet(t.db, KDKMP, { where: sql`id = ${id}`, limit: 1 });
    const rv = m[0];
    if (!rv) fail('ID tidak ditemukan: ' + id);
    const ts = now(t);
    const who = 'Manager KDKMP: ' + u.Nama;
    const lama = str(rv['Operasional Status']).trim();
    await updateRow(t.db, KDKMP, rv._row, {
      'Operasional Status': st,
      'Operasional Tgl': tg,
      'Cek Status Tgl': tg,
      'Update Terakhir': ts,
      'Diupdate Oleh': who,
    });
    await appendRows(
      t.db,
      LAMPIRAN,
      foto.map((f) => ({
        Timestamp: ts,
        ID: id,
        Form: 'mgr',
        Field: 'f_mgr',
        'Nama File': str(f.name || 'foto.jpg'),
        'File ID': f.fileId,
        URL: f.url || '',
        Mime: f.mime,
        Petugas: who,
      })),
    );
    await appendRow(t.db, LOG_STATUS_MANAGER, {
      Timestamp: ts,
      ID: id,
      'Nama Koperasi': str(rv['Nama Koperasi']),
      'Status Sebelum': lama,
      'Status Baru': st,
      'Tgl Kondisi': tg,
      Catatan: cat,
      Foto: foto.map((f) => str(f.url || f.fileId)).join('\n'),
      Oleh: u.Nama,
      Email: u.Email,
    });
    await audit(
      t,
      u.Email,
      u.Nama,
      'STATUS GERAI (MANAGER)',
      id,
      (lama || '-') + ' → ' + st + ' • ' + tg + ' • ' + foto.length + ' foto',
    );
  });
  c.memo.clear();
  return mgrHome(c, u);
}
