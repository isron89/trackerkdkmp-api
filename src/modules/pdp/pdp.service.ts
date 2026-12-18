/** Pemberitahuan PDP: pdpAck_, pdpCfgSet_ (Auth.gs:926–950) */
import { sql } from 'kysely';
import { appendRow, updateRow } from '../../legacy/book.js';
import { str } from '../../legacy/gas.js';
import { PDP_BACA } from '../../legacy/sheets.js';
import { audit, cfg, cfgSet } from '../core/data.js';
import { fail, forget, now, type Ctx, type LUser } from '../core/ctx.js';
import { pdpCfg, pdpInfo } from '../lokasi/lokasi.service.js';

export async function pdpAck(c: Ctx, u: LUser, versi: string) {
  const p = await pdpCfg(c);
  if (versi !== p.versi) fail('Pemberitahuan sudah diperbarui — muat ulang halaman.');
  await c.locked(async (t) => {
    const row = { Email: u.Email, Nama: u.Nama || '', Role: u.Role || '', Versi: versi, Waktu: now(t) };
    const f = await sql<{ id: number }>`SELECT id FROM pdp_baca WHERE email = ${u.Email} ORDER BY id LIMIT 1`.execute(
      t.db,
    );
    if (f.rows[0]) await updateRow(t.db, PDP_BACA, f.rows[0].id, row);
    else await appendRow(t.db, PDP_BACA, row);
  });
  return { ok: true, versi };
}

export async function pdpCfgSet(c: Ctx, u: LUser, o0: unknown) {
  const o = (o0 && typeof o0 === 'object' ? o0 : {}) as Record<string, unknown>;
  const p = await pdpCfg(c);
  const t = (v: unknown, max: number) =>
    [...str(v === undefined ? '' : v)]
      .map((ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch))
      .join('')
      .trim()
      .substring(0, max);
  const pg = t(o.pengendali, 200);
  const kt = t(o.kontak, 200);
  const ds = t(o.dasar, 400);
  const lk = t(o.lokasi, 200);
  const rt = Math.round(Number(o.retensiLog));
  if (!pg || !kt) fail('Pengendali dan kontak wajib diisi.');
  if (!(rt === 0 || (rt >= 12 && rt <= 120))) fail('Retensi log: 0 (nonaktif) atau 12–120 bulan.');
  const ubahTeks =
    pg !== p.pengendali || kt !== p.kontak || (ds && ds !== p.dasar) || (lk && lk !== p.lokasi) || rt !== p.retensiLog;
  await c.locked(async (x) => {
    await cfgSet(x, 'PDP_PENGENDALI', pg, 'Pengendali data pada pemberitahuan PDP');
    await cfgSet(x, 'PDP_KONTAK', kt, 'Kontak pertanyaan / permintaan PDP');
    if (ds) await cfgSet(x, 'PDP_DASAR', ds, 'Dasar pemrosesan pada pemberitahuan PDP');
    if (lk) await cfgSet(x, 'PDP_LOKASI', lk, 'Lokasi penyimpanan pada pemberitahuan PDP');
    await cfgSet(
      x,
      'RETENSI_LOG_BULAN',
      String(rt),
      'Log aktivitas lebih lama dari N bulan dihapus otomatis tiap malam (0 = nonaktif)',
    );
    if (ubahTeks && o.naikVersi !== false)
      await cfgSet(
        x,
        'PDP_VERSI',
        String(Number(p.versi) + 1 || 2),
        'Versi pemberitahuan PDP (naik → semua pengguna membaca ulang)',
      );
    await audit(
      x,
      u.Email,
      u.Nama,
      'UBAH PEMBERITAHUAN PDP',
      '',
      'versi ' + (await cfg(x, 'PDP_VERSI', '1')) + ', retensi log ' + rt + ' bln',
    );
  });
  forget(c, 'cfg');
  return pdpInfo(c, u);
}
