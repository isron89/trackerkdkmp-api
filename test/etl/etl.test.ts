import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '../../src/lib/db.js';
import { MemGasSource } from '../../src/etl/source.js';
import { runEtl } from '../../src/etl/run.js';
import { reconcile } from '../../src/etl/reconcile.js';
import { precheck } from '../../src/etl/precheck.js';
import { DB_URL, freshDb } from '../api/helpers.js';
import { LEGACY_SALT, legacyAvailable, legacyWithScenario } from '../parity/index.js';

describe.skipIf(!legacyAvailable())('ETL gas_row → skema baru (sumber: runtime .gs asli)', () => {
  let pool: pg.Pool;
  let src: MemGasSource;
  beforeAll(async () => {
    await freshDb();
    pool = new pg.Pool({ connectionString: DB_URL, max: 2, options: '-c timezone=Asia/Jakarta' });
    const { L, log } = legacyWithScenario(60);
    expect(log.filter(([, s]) => s.startsWith('GAGAL')).map(([n]) => n)).toEqual(['saveTrx PO2']); // di luar cakupan SBM: memang ditolak lama
    const dump = L.dump();
    // sel bertipe Date (hasil impor xlsx) & teks berawalan ' (cellSafe_) harus ikut terbaca
    const k = dump.sheets.find((s) => s.sheet === 'KDKMP')!;
    k.rows[3]![30] = { $d: '2026-11-03T17:00:00.000Z' }; // Survey Tgl = 4 Nov WIB
    src = new MemGasSource(dump);
  });
  afterAll(async () => {
    await pool.end();
  });

  it('precheck: tidak ada blokir pada data bersih', async () => {
    const p = await precheck(src, pool, { secrets: { AUTH_SALT: LEGACY_SALT } });
    expect(p.rejects.filter((r) => r.severity === 'blokir')).toEqual([]);
    expect(p.bolehCutover).toBe(true);
    expect(p.temuan.find((t) => t.kode === 'T-02')?.jumlah).toBeGreaterThan(0); // 'Sudah Penyaluran' dilaporkan
    expect((await pool.query('SELECT count(*)::int AS n FROM kdkmp')).rows[0].n).toBe(0); // dry-run
  });

  it('run + reconcile: 0 selisih per sel, agregat sama', async () => {
    const s = await runEtl(src, pool, { secrets: { AUTH_SALT: LEGACY_SALT } });
    expect(s.blokir).toBe(false);
    expect(s.props.rahasiaCocok.AUTH_SALT).toBe(true);
    const n = await pool.query<{ t: string; n: number }>(
      `SELECT 'kdkmp' t, count(*)::int n FROM kdkmp UNION ALL SELECT 'po', count(*)::int FROM po UNION ALL SELECT 'users', count(*)::int FROM users
       UNION ALL SELECT 'sessions', count(*)::int FROM sessions UNION ALL SELECT 'user_pin', count(*)::int FROM user_pin UNION ALL SELECT 'gcs_file', count(*)::int FROM gcs_file
       UNION ALL SELECT 'gcs_folder', count(*)::int FROM gcs_folder UNION ALL SELECT 'files', count(*)::int FROM files`,
    );
    const m = Object.fromEntries(n.rows.map((r) => [r.t, r.n]));
    // 08.2: logout menandai sesi kedaluwarsa (kolom 3 = 0), bukan menghapus barisnya → baris itu ikut dipindah apa adanya
    // (ditolak saat dipakai karena sudah kedaluwarsa, lalu dibersihkan job purgeSessions)
    expect(m).toMatchObject({ kdkmp: 60, po: 2, users: 9, sessions: 6, user_pin: 1, gcs_file: 2, files: 2 });
    expect(m.gcs_folder).toBeGreaterThanOrEqual(2);
    const r = await reconcile(src, pool);
    expect(r.contoh).toEqual([]);
    expect(Object.entries(r.agregat).filter(([, v]) => !v.cocok)).toEqual([]);
    expect(r.ok).toBe(true);
    // JSON disimpan apa adanya
    const po = await pool.query<{ pengiriman: string; batal: boolean; catatan: string }>(
      'SELECT pengiriman, batal, catatan FROM po ORDER BY urut',
    );
    expect(JSON.parse(po.rows[0]!.pengiriman)).toHaveLength(2);
    expect(po.rows[1]).toMatchObject({ batal: true, catatan: '=SUM(A1) bukan rumus' }); // E-02: kutip ' dibuang
    const kv = await pool.query("SELECT survey_tgl FROM kdkmp WHERE id = 'KDK00003'");
    expect(kv.rows[0].survey_tgl).toBe('2026-11-04');
    const v = await pool.query('SELECT count(*)::int AS n FROM v_po_pengiriman');
    expect(v.rows[0].n).toBe(2);
  });

  it('run ulang idempotent', async () => {
    await runEtl(src, pool, {});
    const r = await reconcile(src, pool);
    expect(r.ok).toBe(true);
  });

  it('blokir: PO ganda (T-01) & PO tanpa master', async () => {
    const d = JSON.parse(
      JSON.stringify((src as unknown as { d: unknown }).d),
    ) as import('../../src/etl/source.js').LegacyDump;
    const tx = d.sheets.find((s) => s.sheet === 'Transaksi')!;
    const dup = [...tx.rows[1]!];
    dup[0] = 'PO-GANDA';
    tx.rows.push(dup);
    const orphan = [...tx.rows[1]!];
    orphan[0] = 'PO-YATIM';
    orphan[1] = 'KDK99999';
    tx.rows.push(orphan);
    const p = await precheck(new MemGasSource(d), pool, {});
    expect(p.bolehCutover).toBe(false);
    expect(p.rejects.filter((r) => r.severity === 'blokir').map((r) => r.alasan.substring(0, 20))).toEqual([
      'T-01 No PO + ID KDKM',
      'T-01 No PO + ID KDKM',
      'ID KDKMP tidak ada d',
    ]);
  });
});
