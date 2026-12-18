import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyAvailable } from './index.js';
import { norm, setupParity, type Parity } from './harness.js';

describe.skipIf(!legacyAvailable())('paritas SIMELON, MAP harian, monitoring stok (runtime .gs asli vs port)', () => {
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
  const d = (k: number) => new Date(Date.now() + 7 * 3600e3 - k * 864e5).toISOString().slice(0, 10);

  it('SIMELON', async () => {
    await both('agen', 'getSimelon');
    await both('sam', 'bulkSimelon', [[{ 'ID KDKMP': 'KDK00010' }], false]);
    const rows = [
      {
        'ID KDKMP': 'KDK00010',
        'Qty PO': '300',
        'H-1': 10,
        'H-0': 5,
        'H+1': 0,
        'Total Penyaluran': '1.200',
        'ID Reg DDMS': '9000010',
      },
      { 'ID KDKMP': 'KDK00020', 'Qty PO': 100, 'H-1': 1, 'H-0': 1, 'H+1': 1, 'Total Penyaluran': 50 },
      { 'ID KDKMP': 'KDK00020', 'Qty PO': 100 },
      { 'ID KDKMP': 'KDK99999', 'Qty PO': 1 },
      { 'ID KDKMP': 'KDK00030', 'Qty PO': -1 },
    ];
    await both('pusat', 'bulkSimelon', [rows, false]);
    expect((await both('pusat', 'bulkSimelon', [rows, true, '2026-12-10'])).y.ok).toBe(true);
    for (const who of ['pusat', 'region', 'sam', 'sbm']) await both(who, 'getSimelon');
    await both('pusat', 'bulkSimelon', [rows.slice(1, 2), false]);
  });

  it('MAP harian → rekap, tren, stok, profil', async () => {
    await both('agen', 'bulkMapHarian', [[], false]);
    const rows = [
      { 'ID KDKMP': 'KDK00010', Tanggal: d(3), Penerimaan: 100, Penyaluran: 20, 'Stok Akhir': 80 },
      { 'ID KDKMP': 'KDK00010', Tanggal: d(2), Penerimaan: 0, Penyaluran: 30, 'Stok Akhir': '' },
      { 'ID KDKMP': 'KDK00010', Tanggal: d(1), Penerimaan: 0, Penyaluran: 10, 'Stok Akhir': 45 },
      { 'ID KDKMP': 'KDK00010', Tanggal: d(1), Penerimaan: 0, Penyaluran: 10 },
      { 'ID Reg DDMS': '9000020', Tanggal: d(1), Penerimaan: 50, Penyaluran: 5 },
      { 'ID KDKMP': 'KDK00020', Tanggal: d(-2), Penerimaan: 1, Penyaluran: 0 },
      { 'ID KDKMP': 'KDK00030', Tanggal: 'kemarin', Penerimaan: 1 },
      { 'ID KDKMP': 'KDK00040', Tanggal: d(1), Penerimaan: 'x' },
      { 'ID Reg DDMS': '123', Tanggal: d(1) },
    ];
    for (const who of ['pusat', 'sam']) await both(who, 'bulkMapHarian', [rows, false]);
    expect((await both('pusat', 'bulkMapHarian', [rows, true])).y.ok).toBe(true);
    await both('pusat', 'bulkMapHarian', [
      [{ 'ID KDKMP': 'KDK00010', Tanggal: d(2), Penerimaan: 0, Penyaluran: 25 }],
      true,
    ]);
    for (const who of ['pusat', 'region', 'sbm', 'agen']) {
      await both(who, 'getMapTren');
      await both(who, 'getStokMon');
    }
    await both('pusat', 'getProfil', ['KDK00010']);
    await both('sam', 'getProfil', ['KDK00040']);
    await both('pusat', 'getTrx');
    await both('sam', 'rebuildMapRekap');
    await both('pusat', 'rebuildMapRekap');
    await both('pusat', 'getMapTren');
  });

  it('tindak lanjut & pengaturan stok, target gerai', async () => {
    await both('sam', 'setStokTl', ['KDK00040', {}]);
    await both('pusat', 'setStokTl', ['KDK00010', { reminder: '2099-01-01' }]);
    await both('pusat', 'setStokTl', [
      'KDK00010',
      { reminder: d(0), kirim: d(-1), qty: '12.6', catatan: 'kirim besok' },
    ]);
    await both('pusat', 'setStokTl', ['KDK00010', { reminder: d(0), qty: 5 }]);
    await both('pusat', 'getStokMon');
    await both('sam', 'setStokCfg', [{}]);
    await both('pusat', 'setStokCfg', [{ lead: 99 }]);
    await both('pusat', 'setStokCfg', [{ lead: 3, target: 10, kritisTbg: 15, kritisHari: 1, waspadaHari: 5, basi: 3 }]);
    await both('pusat', 'setTargetGerai', [0]);
    await both('pusat', 'setTargetGerai', ['275.4']);
    await both('sbm', 'getSimelon');
  });
});
