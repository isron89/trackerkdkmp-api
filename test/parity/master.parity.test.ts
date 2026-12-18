import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyAvailable } from './index.js';
import { norm, setupParity, type Parity } from './harness.js';

describe.skipIf(!legacyAvailable())('paritas unggahan master, DDMS, prioritas, SBM, tambah lokasi, cek ulang', () => {
  let P: Parity;
  beforeAll(async () => {
    P = await setupParity(60);
  }, 60_000);
  afterAll(async () => P?.close());

  const both = async (who: string, method: string, a: unknown[] = []) => {
    const x = P.old(who, method, a);
    const y = await P.neu(who, method, a);
    expect({ who, method, r: norm(y) }).toEqual({ who, method, r: norm(x) });
    return { x, y };
  };
  const okv = (r: { y: unknown }) => (r.y as { ok: boolean; v: Record<string, unknown> }).v;
  const detail = async (...ids: string[]) => {
    for (const id of ids) await both('pusat', 'getDetail', [id]);
  };

  it('kodeAgrinas & ddmsExport per peran', async () => {
    for (const who of ['pusat', 'region', 'sam', 'sbm', 'agen', 'mgr']) await both(who, 'kodeAgrinas');
    const ids = ['KDK00012', 'KDK00006', 'KDK00030', 'KDK00001', 'KDK00099'];
    for (const who of ['pusat', 'sam', 'sbm', 'agen']) await both(who, 'ddmsExport', [ids]);
    expect((okv(await both('pusat', 'ddmsExport', [ids])).rows as unknown[]).length).toBe(4);
    await both('pusat', 'ddmsExport', [[]]);
  });

  it('bulkDdms: pratinjau & simpan', async () => {
    const rows = [
      {
        'ID KDKMP': 'KDK00010',
        'No Registrasi': '1234560100010123',
        'Tgl Registrasi': '2026-12-01',
        'Nama Bank': 'BRI',
      },
      { 'Kode KDKMP': 'kdkmp_desa_3_11', 'Status DDMS': 'Proses pendaftaran', 'No HP Pemilik': '+62 811 222' },
      { 'ID KDKMP': 'KDK00012', 'No Registrasi': '9000018' },
      { 'ID KDKMP': 'KDK00013', 'Status DDMS': 'Sudah terdaftar' },
      { 'ID KDKMP': 'KDK00014', 'Tgl Registrasi': 'bukan tanggal', 'No Registrasi': '1' },
      { 'ID KDKMP': 'KDK00015' },
      { 'ID KDKMP': 'KDK00010', 'No Registrasi': '77' },
      { 'ID KDKMP': 'KDK99999' },
      { Kota: 'KAB. BOGOR', Kecamatan: 'KEC 5', Kelurahan: 'DESA 17', 'No Agen': '100021', Latitude: '-1' },
      {},
    ];
    for (const who of ['pusat', 'sam', 'sbm']) await both(who, 'bulkDdms', [rows, false]);
    const sd = okv(await both('pusat', 'bulkDdms', [rows, true])).summary as Record<string, number>;
    expect(sd.tambah! + sd.ubah!).toBeGreaterThan(0);
    expect(sd.error).toBeGreaterThan(0);
    await detail('KDK00010', 'KDK00011');
    await both('sam', 'bulkDdms', [[{ 'ID KDKMP': 'KDK00010', 'Status DDMS': 'Belum' }], false]);
    await both('pusat', 'bulkDdms', [[], false]);
  });

  it('bulkPrio & bulkPrioUbah', async () => {
    const rows = [
      { 'ID KDKMP': 'KDK00001', 'Status Prioritas': 'Ya', 'PIC Agrinas': 'Budi  S' },
      { 'Kode KDKMP Agrinas': 'KDKMP_DESA_3_3', Kodim: '0101' },
      { 'ID KDKMP': 'KDK00001' },
      { 'ID KDKMP': 'KDK99999' },
      {},
    ];
    await both('pusat', 'bulkPrio', [rows, false]);
    await both('sam', 'bulkPrio', [rows, false]);
    expect((okv(await both('pusat', 'bulkPrio', [rows, true])).summary as Record<string, number>).ubah).toBeGreaterThan(
      5,
    );
    await detail('KDK00001', 'KDK00003', 'KDK00004');
    const ub = [
      { 'ID KDKMP': 'KDK00002', Aksi: 'Tambah', 'Status Prioritas': 'Data Siap OPS (CC)', Alasan: 'uji' },
      { 'ID KDKMP': 'KDK00001', Aksi: 'Hapus' },
      { 'ID KDKMP': 'KDK00004', Aksi: 'Hapus' },
      { 'ID KDKMP': 'KDK00003', Aksi: 'Ubah', 'PIC Agrinas': 'Ani' },
      { 'ID KDKMP': 'KDK00005', Aksi: 'zzz' },
      { 'ID KDKMP': 'KDK00002', Aksi: 'Tambah' },
      { 'ID KDKMP': 'KDK00006', _persis: true },
    ];
    await both('pusat', 'bulkPrioUbah', [ub, false]);
    const r = await both('pusat', 'bulkPrioUbah', [ub, true]);
    expect(okv(r).idx).toBeTruthy();
    await detail('KDK00001', 'KDK00002', 'KDK00003');
  });

  it('sbmCek & bulkSbmUbah (PO & riwayat ikut)', async () => {
    await both('pusat', 'sbmCek');
    const rows = [
      { 'ID KDKMP': 'KDK00020', 'SBM Baru': 'sbm  aceh selatan', Alasan: 'uji koreksi' },
      { 'ID KDKMP': 'KDK00021', 'SBM Baru': 'SBM Bogor' },
      { 'ID KDKMP': 'KDK00022', 'SBM Baru': 'SBM Entah' },
      { 'ID KDKMP': 'KDK00023' },
      { 'ID KDKMP': 'KDK00020', 'SBM Baru': 'SBM Bogor' },
      { 'Kode KDKMP Agrinas': 'tidak_ada' },
    ];
    await both('pusat', 'bulkSbmUbah', [rows, false]);
    const ss = okv(await both('pusat', 'bulkSbmUbah', [rows, true])).summary as Record<string, number>;
    expect(ss.ubah).toBe(1);
    await both('pusat', 'sbmCek');
    await both('pusat', 'getTrx');
    await detail('KDK00020', 'KDK00021');
  });

  it('bulkOps: gerai operasional & sudah penyaluran', async () => {
    const rows = [
      { 'ID KDKMP': 'KDK00030', 'Tgl Operasi': '2026-12-02' },
      { 'ID KDKMP': 'KDK00031', Tahap: 'Gerai' },
      { 'Kode KDKMP': 'kdkmp_desa_1_33', 'Tgl Operasi': '02/12/2026', SBM: 'SBM X' },
      { 'ID KDKMP': 'KDK00030' },
      { 'ID KDKMP': 'KDK00034', 'Tgl Operasi': 'kemarin' },
      { 'Kode KDKMP': 'tidak_ada' },
      {},
    ];
    await both('pusat', 'bulkOps', [rows, false]);
    expect((okv(await both('pusat', 'bulkOps', [rows, true])).summary as Record<string, number>).ubah).toBe(1);
    await both('pusat', 'bulkOps', [rows, false]);
    await detail('KDK00030', 'KDK00031', 'KDK00033');
  });

  it('tambahLokasi: validasi, duplikat, simpan', async () => {
    const rows = [
      { 'Kode Desa': '1101012001', 'Nama Koperasi': 'KOPERASI BARU A' },
      {
        'Desa/Kel': 'Desa 2',
        Kecamatan: 'kec 1',
        'Kab/Kota': 'Kab. Aceh Selatan',
        'Tetap Tambah': 'Ya',
        Latitude: '-6.1, 106.2',
      },
      { 'Kode Desa': '99.99.99.9999' },
      { 'Desa/Kel': 'Desa 404', Kecamatan: 'Kec 1' },
      { 'Kode Desa': '11.01.01.2003', SBM: 'SBM Baru' },
      { 'Kode Desa': '11.01.01.2003', 'Kode KDKMP Agrinas': 'kdkmp_desa_1_1' },
      { 'Kode Desa': '32.02.02.2004', 'Tetap Tambah': 'ya', Latitude: '50', Longitude: '1' },
      { 'Kode Desa': '32.02.02.2004', 'Tetap Tambah': 'ya', 'Prioritas 2026': 'Ya', 'No HP': '0812 3' },
      { 'Kode Desa': '32.02.02.2004', 'Tetap Tambah': 'ya' },
      { Kecamatan: 'Kec 1' },
    ];
    await both('pusat', 'tambahLokasi', [rows, false]);
    await both('pusat', 'tambahLokasi', [rows, false, { force: true }]);
    const r = await both('pusat', 'tambahLokasi', [rows, true, { force: true }]);
    expect((okv(r).ids as string[]).length).toBeGreaterThan(0);
    for (const id of okv(r).ids as string[]) await detail(id);
    await both('pusat', 'tambahLokasi', [rows, false]);
  });

  it('setCekUlang, kirimNotifCek, surveyExport', async () => {
    await both('pusat', 'setCekUlang', [{ hari: 0 }]);
    await both('pusat', 'setCekUlang', [{ hari: 3, foto: true, email: 'harian' }]);
    await both('pusat', 'getBootstrap', []);
    await both('pusat', 'kirimNotifCek', [{}]);
    expect(okv(await both('pusat', 'kirimNotifCek', [{ semua: true }])).terkirim).toBeGreaterThan(1);
    await both('sam', 'kirimNotifCek', [{}]);
    // 08.2: semua status selain Operasional dipantau (termasuk Tutup Sementara & Tidak Ditemukan, walau sudah disuplai);
    // tanpa foto baru, tanggal cek lama dipertahankan dan tidak lagi diambil dari "Update Terakhir"
    const st: [string, string][] = [
      ['KDK00007', 'Tidak Ditemukan'],
      ['KDK00008', 'Tutup Sementara'],
      ['KDK00009', 'Belum Operasional'],
      ['KDK00011', 'Operasional'],
    ];
    for (const [id, s] of st) {
      await both('pusat', 'submitForm', ['cek', id, { status_gerai: s, tgl: '2026-11-01' }]);
      await detail(id);
    }
    await both('pusat', 'getBootstrap', []);
    expect(okv(await both('pusat', 'kirimNotifCek', [{ semua: true }])).terkirim).toBeGreaterThan(1);
    for (const who of ['pusat', 'region', 'sam', 'sbm', 'agen']) await both(who, 'surveyExport', [[]]);
    expect((okv(await both('pusat', 'surveyExport', [[]])).head as unknown[]).length).toBeGreaterThan(20);
    await both('pusat', 'surveyExport', [['KDK00002', 'KDK00004', 'KDK99999']]);
  });
});
