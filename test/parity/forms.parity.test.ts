import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyAvailable, PNG } from './index.js';
import { norm, setupParity, type Parity } from './harness.js';

describe.skipIf(!legacyAvailable())('paritas form pengecekan (runtime .gs asli vs port)', () => {
  let P: Parity;
  beforeAll(async () => {
    P = await setupParity(60);
  }, 60_000);
  afterAll(async () => P?.close());

  const both = async (who: string, method: string, a: unknown[] = [], b: unknown[] = a) => {
    const x = P.old(who, method, a);
    const y = await P.neu(who, method, b);
    expect({ who, method, r: norm(y) }).toEqual({ who, method, r: norm(x) });
    return { x, y };
  };
  const up = async (id: string, field: string) => {
    const { x, y } = await both('pusat', 'uploadFile', [id, field, field + '.png', 'image/png', PNG]);
    return [(x as { v: unknown }).v, (y as { v: unknown }).v];
  };
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

  it('submitForm: validasi & penolakan', async () => {
    await both('pusat', 'submitForm', ['xx', 'KDK00001', {}]);
    await both('agen', 'submitForm', ['cek', 'KDK00001', {}]);
    await both('sam', 'submitForm', ['cek', 'KDK00040', {}]);
    await both('pusat', 'submitForm', ['cek', 'KDK99999', {}]);
    await both('pusat', 'submitForm', ['cek', 'KDK00001', { _parsial: true }]);
    await both('pusat', 'submitForm', [
      'cek',
      'KDK00001',
      { status_gerai: 'Operasional', status_outlet: 'Sudah Operasional', cek_outlet: [] },
    ]);
  });

  it('submitForm: survey lengkap + foto + agen + outlet', async () => {
    const [fa, fb] = await up('KDK00003', 'f_depan');
    const ans = (f: unknown) => ({
      tgl: today,
      pic_sesuai: false,
      pic_nama: 'Bu Ani',
      pic_hp: '0812',
      wil_sesuai: true,
      alamat_sesuai: false,
      alamat_koreksi: 'Jl. Baru 1',
      gps: { lat: -6.1, lng: 106.8, acc: 12.4 },
      akses_truk: 'Ya',
      dokumen: ['NIB dengan KBLI 47772'],
      kesimpulan: 'Layak',
      status_gerai: 'Operasional',
      agen_utama: { soldto: '100021', nama: 'PT AGEN X' },
      cek_outlet: ['Agen sudah konfirmasi penugasan', 'Outlet terdaftar di MAP & akun aktif'],
      status_outlet: 'Sudah Operasional',
      tgl_operasi: today,
      ddms_status: 'Sudah terdaftar',
      ddms_noreg: 'REG-1',
      ddms_tglreg: today,
      ddms_ktp: '1234567890123456',
      f_depan: [f],
      catatan: '=1+1',
    });
    const r = await both('pusat', 'submitForm', ['cek', 'KDK00003', ans(fa)], ['cek', 'KDK00003', ans(fb)]);
    expect(r.y.ok).toBe(true);
    await both('pusat', 'getDetail', ['KDK00003']);
    await both('pusat', 'agenLog');
    // agen saja (parsial) & gerai belum operasional tanpa foto
    await both('sbm', 'submitForm', [
      'cek',
      'KDK00005',
      { _parsial: true, agen_utama: { soldto: '100031', nama: 'PT AGEN Y' } },
    ]);
    expect(
      (
        await both('pusat', 'submitForm', [
          'cek',
          'KDK00005',
          { status_gerai: 'Belum Operasional', tgl: today, kendala: ['Belum ada modal / stok'] },
        ])
      ).y.ok,
    ).toBe(true);
    await both('pusat', 'submitForm', [
      'cek',
      'KDK00006',
      { status_gerai: 'Tidak Ditemukan', agen_utama: { soldto: '1', nama: 'x' } },
    ]);
    await both('pusat', 'getDetail', ['KDK00005']);
    await both('pusat', 'getDetail', ['KDK00006']);
    const ia = P.old('pusat', 'getIndex') as { v: string };
    const ib = (await P.neu('pusat', 'getIndex')) as { v: { base: unknown[][] } };
    const pa = JSON.parse(ia.v) as { base: unknown[][]; delta: Record<string, unknown[]> };
    expect(norm(ib.v.base)).toEqual(norm(pa.base.map((r) => pa.delta[r[0] as string] ?? r)));
    // unduhan data survey memakai jawaban yang baru disimpan
    for (const who of ['pusat', 'sam', 'sbm']) await both(who, 'surveyExport', [[]]);
    const sx = (await both('pusat', 'surveyExport', [['KDK00005', 'KDK00006']])).y as { v: { rows: unknown[] } };
    expect(sx.v.rows.length).toBe(2);
    await both('pusat', 'ddmsExport', [['KDK00005', 'KDK00006']]);
  });
});
