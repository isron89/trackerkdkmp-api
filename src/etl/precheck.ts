/**
 * Pre-check sebelum ETL final (06 §6): ETL dijalankan penuh lalu di-ROLLBACK, dan
 * temuan dikumpulkan. Hasilnya dikirim untuk dibersihkan di aplikasi lama.
 *   blokir     : cutover TIDAK boleh jalan (T-01 PO ganda, kunci ganda, PO tanpa master,
 *                kolom wajib kosong, AUTH_SALT beda)
 *   sel        : nilai sel tidak terbaca (tanggal/angka) -> kolom kosong di sistem baru
 *   peringatan : dipindah apa adanya, dilaporkan (T-02 outlet, T-04 nilai PO, email
 *                dinormalisasi, sheet di buku lain, kolom tidak sesuai)
 */
import type pg from 'pg';
import { runEtl, type EtlOptions, type EtlSummary } from './run.js';
import type { GasSource } from './source.js';

export interface PrecheckResult {
  ringkasan: EtlSummary;
  temuan: { kode: string; judul: string; jumlah: number; contoh: unknown[] }[];
  rejects: { severity: string; alasan: string; sheet: string; idx: number }[];
  bolehCutover: boolean;
}

export async function precheck(
  source: GasSource,
  pool: pg.Pool,
  opt: Omit<EtlOptions, 'dryRun' | 'inspect'> = {},
): Promise<PrecheckResult> {
  const temuan: PrecheckResult['temuan'] = [];
  const q = async (client: pg.PoolClient, kode: string, judul: string, sql: string) => {
    const r = await client.query(sql);
    if (r.rowCount) temuan.push({ kode, judul, jumlah: r.rowCount, contoh: r.rows.slice(0, 20) });
  };
  const ringkasan = await runEtl(source, pool, {
    ...opt,
    dryRun: true,
    inspect: async (c) => {
      await q(
        c,
        'T-02',
        'Outlet Status di luar pilihan aplikasi (dipindah apa adanya)',
        `SELECT id, outlet_status FROM kdkmp WHERE outlet_status IS NOT NULL AND outlet_status NOT IN ('Belum Siap','Siap Beroperasi','Sudah Operasional') ORDER BY urut`,
      );
      await q(
        c,
        'T-03',
        'PO tanpa Tgl PO',
        `SELECT po_id, no_po, kdkmp_id, batch FROM po WHERE tgl_po IS NULL ORDER BY urut`,
      );
      await q(
        c,
        'T-04',
        'Nilai PO tidak sesuai HARGA_TABUNG',
        `SELECT po_id, no_po, qty_po, nilai_po FROM po, (SELECT NULLIF(nilai, '')::numeric AS h FROM config WHERE kunci = 'HARGA_TABUNG') c
          WHERE c.h > 0 AND nilai_po IS NOT NULL AND nilai_po <> c.h * qty_po ORDER BY urut`,
      );
      await q(
        c,
        'T-06',
        'PO tanpa Agen SoldTo',
        `SELECT po_id, no_po, kdkmp_id FROM po WHERE agen_soldto IS NULL ORDER BY urut`,
      );
      await q(
        c,
        'DDMS',
        'No Registrasi DDMS ganda (tanpa beda huruf besar/kecil)',
        `SELECT lower(ddms_no_registrasi) AS no_reg, array_agg(id ORDER BY urut) AS ids FROM kdkmp WHERE ddms_no_registrasi IS NOT NULL GROUP BY 1 HAVING count(*) > 1`,
      );
      await q(
        c,
        'FILE',
        'Lampiran terdaftar tanpa objek file',
        `SELECT f.id, f.kdkmp_id, f.file_id FROM files f LEFT JOIN gcs_file g ON g.id = f.file_id WHERE g.id IS NULL ORDER BY f.id`,
      );
      await q(
        c,
        'USER',
        'Pengguna aktif tanpa PIN (akan login OTP)',
        `SELECT u.email FROM users u WHERE u.status = 'Aktif' AND NOT EXISTS (SELECT 1 FROM user_pin p WHERE p.pin_key LIKE 'PIN_%' LIMIT 1) LIMIT 1`,
      );
    },
  });
  const rj = await pool.query<{ sheet: string; idx: number; alasan: string }>(
    'SELECT sheet, idx, alasan FROM etl_reject WHERE run_id = $1 ORDER BY id',
    [ringkasan.runId],
  );
  const rejects = rj.rows.map((r) => ({
    severity: /^\[(\w+)\]/.exec(r.alasan)?.[1] ?? '',
    alasan: r.alasan.replace(/^\[\w+\] /, ''),
    sheet: r.sheet,
    idx: r.idx,
  }));
  const ddmsDup = temuan.some((t) => t.kode === 'DDMS');
  return {
    ringkasan,
    temuan: temuan.filter((t) => t.kode !== 'USER'),
    rejects,
    bolehCutover: !ringkasan.blokir && !ddmsDup,
  };
}
