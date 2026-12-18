/* Skenario operasional yang dijalankan di runtime .gs ASLI untuk menghasilkan data
 * realistis (PO, pengiriman bertahap, lampiran, log, audit, sesi, PIN, …).
 * Dipakai: (1) sumber ETL di tes migrasi, (2) titik awal tes paritas method. */
'use strict';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function runScenario(L) {
  const log = [];
  const step = (nama, fn) => {
    try {
      const r = fn();
      log.push([nama, 'ok']);
      return r;
    } catch (e) {
      log.push([nama, 'GAGAL: ' + e.message]);
      return null;
    }
  };
  const T = {};
  ['pusat', 'region', 'sam', 'sbm', 'agen', 'mgr'].forEach((k) => {
    T[k] = step('login ' + k, () => L.login(k + '@kdkmp.test'));
  });
  step('ackPdp pusat', () => L.api(T.pusat, 'ackPdp', ['1']));
  step('setPin sbm', () => L.ctx.setPin_(L.G.ctx.usersMap_()['sbm@kdkmp.test'], '385194'));
  step('setTargetGerai', () => L.api(T.pusat, 'setTargetGerai', [350]));
  // PO di lokasi tahap 3 (KDK00010, KDK00020, …)
  const f1 = step('upload f_po', () => L.api(T.pusat, 'uploadFile', ['KDK00010', 'f_po', 'po.png', 'image/png', PNG]));
  const f2 = step('upload f_serah', () =>
    L.api(T.pusat, 'uploadFile', ['KDK00010', 'f_serah', 'serah.png', 'image/png', PNG]),
  );
  step('saveTrx baru', () =>
    L.api(T.pusat, 'saveTrx', [
      {
        'ID KDKMP': 'KDK00010',
        'No PO': 'P1001',
        'Tgl PO': '2026-11-20',
        'Qty PO': '300',
        'Nilai PO': '4620000',
        Lampiran: { f_po: f1 ? [f1] : [] },
      },
      '',
    ]),
  );
  const po1 = step('cari PO', () => L.ctx.trxRead_(true).filter((o) => o['No PO'] === 'P1001')[0]['PO ID']);
  step('saveTrx kirim', () =>
    L.api(T.pusat, 'saveTrx', [
      {
        'No PO': 'P1001',
        'Tgl PO': '2026-11-20',
        'Qty PO': '300',
        'Nilai PO': '4620000',
        Pengiriman: [
          {
            tgl: '2026-11-25',
            qty: 100,
            ba: 'BA-01',
            terima: true,
            waktu: '2026-11-25T10:15',
            penerima: 'Pak Kades',
            f_serah: f2 ? [f2] : [],
          },
          { tgl: '2026-11-28', qty: 50, ba: 'BA-02' },
        ],
        Lampiran: { f_po: f1 ? [f1] : [] },
        'Tabung Perdana': 'Pinjam',
        'Qty Tabung Perdana': '150',
      },
      po1,
    ]),
  );
  step('saveTrx PO2', () =>
    L.api(T.sbm, 'saveTrx', [
      { 'ID KDKMP': 'KDK00040', 'No PO': 'P2002', 'Tgl PO': '2026-11-21', 'Qty PO': '200', 'Jenis Dok': 'RFQ' },
      '',
    ]),
  );
  step('saveTrx PO3 batal', () =>
    L.api(T.pusat, 'saveTrx', [
      { 'ID KDKMP': 'KDK00030', 'No PO': 'P3003', 'Qty PO': '100', Batal: true, Catatan: '=SUM(A1) bukan rumus' },
      '',
    ]),
  );
  step('saveUser baru', () =>
    L.api(T.pusat, 'saveUser', [
      {
        Email: 'Baru@KDKMP.test ',
        Nama: 'Pengguna Baru',
        Jabatan: 'SBM',
        Role: 'SBM',
        Cakupan: 'SBM Bogor',
        Status: 'Aktif',
      },
      '',
    ]),
  );
  step('logout agen', () => L.G.runAs('', () => L.ctx.logout(T.agen)));
  return { log, T };
}
module.exports = { runScenario, PNG };
