import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyAvailable } from './index.js';
import { noTs, setupParity, type Parity } from './harness.js';

describe.skipIf(!legacyAvailable())('paritas modul pengguna, PDP, Manager (runtime .gs asli vs port)', () => {
  let P: Parity;
  beforeAll(async () => {
    P = await setupParity(60);
  }, 60_000);
  afterAll(async () => P?.close());

  /** jalankan di keduanya (urutan sama → data tetap sama), bandingkan */
  const both = async (who: string, method: string, args: unknown[] = []) => {
    const a = P.old(who, method, args);
    const b = await P.neu(who, method, args);
    expect({ who, method, r: noTs(b) }).toEqual({ who, method, r: noTs(a) });
    return a;
  };

  it.each(['pusat', 'region', 'sam', 'agen', 'mgr'])('listUsers / mgrKandidat — %s', async (who) => {
    await both(who, 'listUsers');
    await both(who, 'mgrKandidat');
  });

  it('saveUser: validasi & simpan (Pusat dan Region)', async () => {
    await both('pusat', 'saveUser', [{ Email: 'salah', Nama: 'x', Role: 'SAM' }, '']);
    await both('pusat', 'saveUser', [{ Email: 'a@b.co', Nama: '', Role: 'SAM' }, '']);
    await both('pusat', 'saveUser', [{ Email: 'a@b.co', Nama: 'A', Role: 'Dewa' }, '']);
    await both('pusat', 'saveUser', [
      { Email: 'baru1@kdkmp.test', Nama: 'Baru Satu', Role: 'SAM', Cakupan: 'SAM Aceh' },
      '',
    ]);
    await both('pusat', 'saveUser', [
      {
        Email: 'baru2@kdkmp.test',
        Nama: 'Baru Dua',
        Role: 'SBM',
        Cakupan: 'SBM Bogor',
        'Pjs SBM': 'sbm sukabumi; SBM Bogor',
      },
      '',
    ]);
    await both('pusat', 'saveUser', [
      { Email: 'baru2@kdkmp.test', Nama: 'Baru Dua', Role: 'SBM', Cakupan: 'SBM Bogor', 'Pjs SBM': 'Tak Ada' },
      'baru2@kdkmp.test',
    ]);
    await both('pusat', 'saveUser', [
      { Email: 'mgr2@kdkmp.test', Nama: 'Mgr 2', Role: 'Manager', Cakupan: 'kdk00001, KDK00003;KDK00001' },
      '',
    ]);
    await both('pusat', 'saveUser', [
      { Email: 'mgr3@kdkmp.test', Nama: 'Mgr 3', Role: 'Manager', Cakupan: 'KDK99999' },
      '',
    ]);
    await both('pusat', 'saveUser', [
      { Email: 'pusat@kdkmp.test', Nama: 'Admin', Role: 'SAM', Cakupan: 'SAM Aceh' },
      'pusat@kdkmp.test',
    ]);
    await both('region', 'saveUser', [{ Email: 'r1@kdkmp.test', Nama: 'R satu', Role: 'Pusat' }, '']);
    await both('region', 'saveUser', [
      { Email: 'r2@kdkmp.test', Nama: 'R dua', Role: 'SBM', Cakupan: 'SBM Bogor' },
      '',
    ]);
    await both('region', 'saveUser', [
      { Email: 'r3@kdkmp.test', Nama: 'R tiga', Role: 'SAM', Cakupan: 'SAM Aceh' },
      '',
    ]);
    await both('region', 'saveUser', [
      { Email: 'region@kdkmp.test', Nama: 'x', Role: 'SAM', Cakupan: 'SAM Aceh' },
      'region@kdkmp.test',
    ]);
    await both('pusat', 'listUsers');
  });

  it('bulkUsers & bulkPjs: pratinjau lalu simpan', async () => {
    const rows = [
      { Email: 'b1@kdkmp.test', Nama: 'B1', Role: 'sam', Cakupan: 'Aceh' },
      { Email: 'b2@kdkmp.test', Nama: 'B2', Role: 'SBM', Jabatan: 'SBM Bogor', Status: 'nonaktif' },
      { Email: 'b2@kdkmp.test', Nama: 'B2', Role: 'SBM', Jabatan: 'SBM Bogor' },
      { Email: 'b3@kdkmp.test', Nama: 'B3', Role: 'regional', Cakupan: 'R1' },
      { Email: 'b4@kdkmp.test', Nama: 'B4', Role: 'agen', Cakupan: '99' },
      { Email: '', Nama: 'vacant', Role: 'agen', Cakupan: '1' },
      { Email: 'sam@kdkmp.test', Nama: 'SAM Aceh', Role: 'SAM', Cakupan: 'SAM Aceh', Jabatan: 'SAM' },
      { Email: 'b5@kdkmp.test', Nama: 'B5', Role: 'manajer kdkmp', Cakupan: 'KDK00005' },
      { Email: 'x', Nama: 'X', Role: 'SAM' },
    ];
    await both('pusat', 'bulkUsers', [rows, false]);
    await both('region', 'bulkUsers', [rows, false]);
    await both('pusat', 'bulkUsers', [rows, true]);
    const pjs = [
      { Email: 'sbm@kdkmp.test', 'Jabatan Pjs': 'SBM Sukabumi' },
      { Email: 'sbm@kdkmp.test', 'Jabatan Pjs': 'sbm bogor' },
      { Email: 'pjs9@kdkmp.test', Nama: 'Pjs Sembilan', 'Jabatan Pjs': 'SBM Bogor' },
      { Email: 'sam@kdkmp.test', 'Jabatan Pjs': 'SBM Bogor' },
      { Email: 'pjs8@kdkmp.test', 'Jabatan Pjs': 'SBM Bogor' },
      { Email: 'q@kdkmp.test', 'Jabatan Pjs': 'tidak ada' },
    ];
    await both('pusat', 'bulkPjs', [pjs, false]);
    await both('pusat', 'bulkPjs', [pjs, true]);
  });

  it('resetPin & deleteUser', async () => {
    await both('pusat', 'resetPin', ['sbm@kdkmp.test']);
    await both('pusat', 'resetPin', ['tidakada@kdkmp.test']);
    await both('region', 'resetPin', ['pusat@kdkmp.test']);
    await both('pusat', 'deleteUser', ['pusat@kdkmp.test']);
    await both('pusat', 'deleteUser', ['b1@kdkmp.test']);
    await both('pusat', 'deleteUser', ['b1@kdkmp.test']);
  });

  it('PDP: ackPdp & setPdpCfg', async () => {
    await both('sam', 'ackPdp', ['9']);
    await both('sam', 'ackPdp', ['1']);
    await both('sam', 'getBootstrap', ['x']).then(() => undefined);
    await both('sam', 'setPdpCfg', [{}]);
    await both('pusat', 'setPdpCfg', [{ pengendali: '', kontak: 'x' }]);
    await both('pusat', 'setPdpCfg', [{ pengendali: 'PPN', kontak: 'pdp@x', retensiLog: 5 }]);
    await both('pusat', 'setPdpCfg', [{ pengendali: 'PPN', kontak: 'pdp@x', retensiLog: 24 }]);
    await both('sam', 'me');
  });

  it('Manager: mgrHome & mgrSubmit', async () => {
    await both('mgr', 'mgrHome');
    await both('mgr', 'mgrSubmit', ['KDK00001', { status: 'Operasional' }]);
    await both('mgr', 'mgrSubmit', ['KDK00002', { status: 'X' }]);
    await both('mgr', 'mgrSubmit', ['KDK00002', { status: 'Tutup Sementara', tgl: '2026-01-01' }]);
    await both('mgr', 'mgrSubmit', ['KDK00002', { status: 'Operasional', tgl: '2999-01-01' }]);
    await both('mgr', 'mgrSubmit', [
      'KDK00002',
      { status: 'Operasional', tgl: new Date().toISOString().slice(0, 10), foto: [] },
    ]);
    await both('mgr', 'mgrSubmit', [
      'KDK00002',
      {
        status: 'Operasional',
        tgl: new Date().toISOString().slice(0, 10),
        foto: [{ fileId: 'palsu', mime: 'image/png' }],
      },
    ]);
  });
});
