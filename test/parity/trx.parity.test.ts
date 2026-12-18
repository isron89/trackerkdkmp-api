import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyAvailable, PNG } from './index.js';
import { norm as norm0, setupParity, strip, type Parity } from './harness.js';

/** _row profil agen tidak dikirim lagi (nomor baris internal) */
const norm = <T>(v: T) => norm0(strip(v, ['_row']));

const WHO = ['pusat', 'region', 'sam', 'sbm', 'agen'];

describe.skipIf(!legacyAvailable())('paritas modul transaksi PO (runtime .gs asli vs port)', () => {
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
  /** unggah file yang sama di kedua runtime → masing-masing referensinya */
  const up = async (id: string, field: string) => {
    const { x, y } = await both('pusat', 'uploadFile', [id, field, field + '.png', 'image/png', PNG]);
    return [(x as { v: unknown }).v, (y as { v: unknown }).v];
  };
  const poId = (r: unknown, no: string) =>
    ((r as { v: { rows: Record<string, string>[] } }).v.rows.find((o) => o['No PO'] === no) ?? {})['PO ID'];

  it.each(WHO)('getTrx / agenLog — %s', async (who) => {
    await both(who, 'getTrx');
    await both(who, 'agenLog');
  });

  it('saveTrx: validasi, PO baru, kirim bertahap, tagih, bayar', async () => {
    await both('pusat', 'saveTrx', [{ 'ID KDKMP': 'KDK00011', 'No PO': 'X', 'Qty PO': 1 }, '']); // bukan tahap 3
    await both('pusat', 'saveTrx', [{ 'ID KDKMP': 'KDK00020', 'No PO': '', 'Qty PO': 1 }, '']);
    await both('pusat', 'saveTrx', [{ 'ID KDKMP': 'KDK00020', 'No PO': 'P9', 'Qty PO': 0 }, '']);
    await both('agen', 'saveTrx', [{ 'ID KDKMP': 'KDK00020', 'No PO': 'P9', 'Qty PO': 5 }, '']);
    await both('sam', 'saveTrx', [{ 'ID KDKMP': 'KDK00040', 'No PO': 'P9', 'Qty PO': 5 }, '']);
    const [fpoA, fpoB] = await up('KDK00020', 'f_po');
    const r = await both(
      'pusat',
      'saveTrx',
      [
        {
          'ID KDKMP': 'KDK00020',
          'No PO': 'P2020',
          'Tgl PO': '2026-12-01',
          'Qty PO': '1.000',
          Lampiran: { f_po: [fpoA] },
        },
        '',
      ],
      [
        {
          'ID KDKMP': 'KDK00020',
          'No PO': 'P2020',
          'Tgl PO': '2026-12-01',
          'Qty PO': '1.000',
          Lampiran: { f_po: [fpoB] },
        },
        '',
      ],
    );
    const idA = poId(r.x, 'P2020');
    const idB = poId(r.y, 'P2020');
    expect(idA && idB).toBeTruthy();
    const [fsA, fsB] = await up('KDK00020', 'f_serah');
    const [ftA, ftB] = await up('KDK00020', 'f_tagih');
    const body = (fs: unknown, ft: unknown, fpo: unknown, extra: Record<string, unknown> = {}) => ({
      'No PO': 'P2020',
      'Tgl PO': '2026-12-01',
      'Qty PO': '1',
      Lampiran: { f_po: [fpo], f_tagih: [ft] },
      Pengiriman: [
        {
          tgl: '2026-12-02',
          qty: 1,
          ba: 'BA9',
          terima: true,
          waktu: '2026-12-02T09:00',
          penerima: 'Bu Lurah',
          f_serah: [fs],
        },
      ],
      ...extra,
    });
    // kirim melebihi qty
    await both(
      'pusat',
      'saveTrx',
      [{ ...body(fsA, ftA, fpoA), 'Qty PO': '0.5' }, idA],
      [{ ...body(fsB, ftB, fpoB), 'Qty PO': '0.5' }, idB],
    );
    await both(
      'pusat',
      'saveTrx',
      [
        body(fsA, ftA, fpoA, {
          'Qty PO': '10',
          'Status Tagih': 'Sudah Ditagih',
          'Nilai Tagihan': '15400',
          'Status Bayar': 'Lunas',
          'Nilai Bayar': '99999',
        }),
        idA,
      ],
      [
        body(fsB, ftB, fpoB, {
          'Qty PO': '10',
          'Status Tagih': 'Sudah Ditagih',
          'Nilai Tagihan': '15400',
          'Status Bayar': 'Lunas',
          'Nilai Bayar': '99999',
        }),
        idB,
      ],
    );
    await both(
      'pusat',
      'saveTrx',
      [
        body(fsA, ftA, fpoA, {
          'Qty PO': '10',
          'Status Tagih': 'Sudah Ditagih',
          'Nilai Tagihan': '15400',
          'Status Bayar': 'Dibayar Sebagian',
          'Nilai Bayar': '5000',
          'Tabung Perdana': 'beli',
          'Qty Tabung Perdana': '10',
        }),
        idA,
      ],
      [
        body(fsB, ftB, fpoB, {
          'Qty PO': '10',
          'Status Tagih': 'Sudah Ditagih',
          'Nilai Tagihan': '15400',
          'Status Bayar': 'Dibayar Sebagian',
          'Nilai Bayar': '5000',
          'Tabung Perdana': 'beli',
          'Qty Tabung Perdana': '10',
        }),
        idB,
      ],
    );
    await both('pusat', 'getDocData', [idA], [idB]);
    await both('agen', 'getDocData', [idA], [idB]);
    await both('pusat', 'getTrx');
    await both('pusat', 'getDetail', ['KDK00020']);
    // file palsu
    await both(
      'pusat',
      'saveTrx',
      [body(fsA, ftA, { fileId: 'palsu', name: 'x' }), idA],
      [body(fsB, ftB, { fileId: 'palsu', name: 'x' }), idB],
    );
  });

  it('saveAgenProfil & addAgen', async () => {
    await both('agen', 'saveAgenProfil', ['999', {}]);
    await both('agen', 'saveAgenProfil', ['100001', { Alamat: 'Jl. Satu', Bank: 'BRI' }]);
    await both('pusat', 'saveAgenProfil', ['100001', { NPWP: '01.234' }]);
    await both('pusat', 'saveAgenProfil', ['123', {}]);
    await both('agen', 'addAgen', [{ soldto: '5555', nama: 'PT X', kab: '11.01' }]);
    await both('pusat', 'addAgen', [{ soldto: '12', nama: 'PT X', kab: '11.01' }]);
    await both('pusat', 'addAgen', [{ soldto: '5555', nama: 'PT  Agen  baru', kab: 'xx' }]);
    const boot = P.old('pusat', 'getBootstrap') as { v: { wil: { kab: string[][] } } };
    await both('pusat', 'addAgen', [{ soldto: '5555', nama: 'PT  Agen  baru', kab: boot.v.wil.kab[0]![0] }]);
    await both('pusat', 'addAgen', [{ soldto: '5555', nama: 'PT  Agen  baru', kab: boot.v.wil.kab[0]![0] }]);
  });

  it('bulkPo: pratinjau & simpan', async () => {
    const rows = [
      {
        'No PO': 'B1',
        'ID KDKMP': 'KDK00030',
        'Qty PO': '20',
        'Tgl PO': '05/12/2026',
        'Agen Nama': 'PT AGEN ACEH SELATAN 1',
      },
      {
        'No PO': 'B2',
        'ID KDKMP': 'KDK00040',
        'Qty PO': '1.500',
        'Qty Kirim': '1500',
        'Diterima KDKMP': 'ya',
        'Status Tagih': 'sudah',
        'Nilai Tagihan': 'Rp 23.100.000',
      },
      { 'No PO': 'B3', 'ID KDKMP': 'KDK00011', 'Qty PO': '5' },
      { 'No PO': 'B1', 'ID KDKMP': 'KDK00030', 'Qty PO': '20' },
      { 'No PO': 'P1001', 'Qty Kirim': '300', 'Status Kirim': 'lengkap' },
      { 'No PO': '', 'ID KDKMP': 'KDK00030' },
      { 'No PO': 'B4', 'ID KDKMP': 'KDK99999', 'Qty PO': '5' },
      { 'No PO': 'B5', 'ID KDKMP': 'KDK00050', 'Qty PO': 'abc' },
      { 'No PO': 'B6', Produk: 'LPG 12 kg' },
      { 'No PO': 'B7', 'ID KDKMP': 'KDK00050', 'Qty PO': '5', 'Status Bayar': 'lunas' },
      { 'No PO': 'B8', 'ID KDKMP': 'KDK00060', 'Qty PO': '5', 'Tgl PO': 46000 },
    ];
    for (const who of ['pusat', 'sam', 'agen']) await both(who, 'bulkPo', [rows, false]);
    await both('pusat', 'bulkPo', [rows, true]);
    const ia = P.old('pusat', 'getIndex') as { v: string };
    const ib = (await P.neu('pusat', 'getIndex')) as { v: { base: unknown[][] } };
    const pa = JSON.parse(ia.v) as { base: unknown[][]; delta: Record<string, unknown[]> };
    expect(norm(ib.v.base)).toEqual(norm(pa.base.map((r) => pa.delta[r[0] as string] ?? r)));
    await both('pusat', 'agenLog');
    await both('pusat', 'bulkPo', [
      [{ 'No PO': 'B1', 'ID KDKMP': 'KDK00030', 'Agen Nama': 'PT AGEN ACEH SELATAN 2' }],
      true,
    ]);
    await both('pusat', 'agenLog');
    await both('agen', 'bulkPo', [[{ 'No PO': 'P1001', 'Qty PO': '999', Catatan: 'dari agen' }], false]);
  });

  it('stok MAP: setStokMap & bulkStok', async () => {
    await both('agen', 'setStokMap', ['KDK00010', 5, '']);
    await both('sam', 'setStokMap', ['KDK00040', 5, '']);
    await both('pusat', 'setStokMap', ['KDK00010', -1, '']);
    await both('pusat', 'setStokMap', ['KDK00010', 12, '2026-12-01']);
    await both('pusat', 'setStokMap', ['KDK00010', 12, '01/12/2026']);
    await both('pusat', 'bulkStok', [
      [
        { 'ID KDKMP': 'KDK00010', 'Stok In Hand': 3 },
        { 'Kode KDKMP': 'tidak ada', 'Stok In Hand': 1 },
        { 'ID KDKMP': 'KDK00010', 'Stok In Hand': 3 },
        { 'ID KDKMP': 'KDK00020', 'Stok In Hand': 'x' },
        { 'ID KDKMP': 'KDK00020', 'Stok In Hand': 4, 'Tgl Stok': 'kemarin' },
      ],
      false,
    ]);
    await both('pusat', 'bulkStok', [[{ 'ID KDKMP': 'KDK00020', 'Stok In Hand': 4, 'Tgl Stok': '2026-12-03' }], true]);
    await both('pusat', 'getTrx');
  });
});
