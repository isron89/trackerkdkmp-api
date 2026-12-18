/**
 * Job terjadwal pengganti trigger Apps Script (Cloud Scheduler → POST /jobs/<nama>, OIDC):
 *  - notif-cek-ulang  : notifCekUlang (trigger harian 07.00; mingguan = hanya Senin)
 *  - laporan-mingguan : scheduledReport (trigger Senin 07.00)
 *  - retensi-log      : retensiLog_ (dulu ikut refreshIndex pukul 02.00)
 * refreshIndex (tiap 10 menit) tidak diperlukan lagi: index dibangun dari DB dengan cache per versi data.
 */
import { sql } from 'kysely';
import { AUDIT, LOG_PENGECEKAN, LOG_STATUS_MANAGER, LOG_TRANSAKSI } from '../../legacy/sheets.js';
import { audit } from '../core/data.js';
import { baseCtx, type CtxDeps } from '../core/ctxFactory.js';
import type { Ctx, LUser } from '../core/ctx.js';
import { pdpCfg } from '../lokasi/lokasi.service.js';
import { notifCekUlang } from '../master/lokasiBaru.service.js';
import { scheduledReport } from '../report/report.service.js';
import type { JobFn } from './jobs.routes.js';

const SISTEM = { Email: 'sistem', Nama: 'Sistem', Role: 'Pusat', Cakupan: 'Semua', Status: 'Aktif' } as LUser;
export const sysCtx = (d: CtxDeps): Ctx => baseCtx(d, SISTEM);

/** retensiLog_ (Auth.gs:952): hapus log lama dari RETENSI_LOG_BULAN bulan (maks 20.000 baris per tabel per jalan) */
export async function retensiLog(c: Ctx) {
  const n = (await pdpCfg(c)).retensiLog;
  if (!n) return null;
  const d = new Date(c.clock.now().getTime() + 7 * 3600e3);
  d.setUTCMonth(d.getUTCMonth() - n);
  const batas = d.toISOString().substring(0, 10);
  const hasil: Record<string, number> = {};
  for (const def of [AUDIT, LOG_TRANSAKSI, LOG_PENGECEKAN, LOG_STATUS_MANAGER]) {
    const r = await sql`DELETE FROM ${sql.table(def.table)} WHERE id IN (
        SELECT id FROM ${sql.table(def.table)} WHERE timestamp < ${batas + ' 00:00:00+07'}::timestamptz ORDER BY id LIMIT 20000)`.execute(
      c.db,
    );
    const k = Number(r.numAffectedRows ?? 0);
    if (k) hasil[def.sheet] = k;
  }
  if (Object.keys(hasil).length)
    await audit(
      c,
      'sistem',
      'Retensi otomatis',
      'HAPUS LOG LAMA',
      '',
      'sebelum ' + batas + ': ' + JSON.stringify(hasil),
    );
  return hasil;
}

export function legacyJobs(d: CtxDeps): Record<string, JobFn> {
  return {
    'notif-cek-ulang': () => notifCekUlang(sysCtx(d)),
    'laporan-mingguan': () => scheduledReport(sysCtx(d)),
    'retensi-log': () => retensiLog(sysCtx(d)),
  };
}
