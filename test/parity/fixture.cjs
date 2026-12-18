/* Data contoh deterministik untuk tes paritas & ETL. Bentuk sheet mengikuti
 * kdkmp-migrasi/02_KAMUS_DATA.md (header persis), isi sintetis (tanpa data pribadi). */
'use strict';

const KDKMP_COLS = [
  'ID',
  'Internal ID',
  'NIK Koperasi',
  'Nama Koperasi',
  'Kode Desa',
  'Provinsi',
  'Kab/Kota',
  'Kecamatan',
  'Desa/Kel',
  'Status Wilayah',
  'Wilayah Asal',
  'Alamat',
  'Latitude',
  'Longitude',
  'Status Koordinat',
  'Regional',
  'SAM',
  'SBM',
  'Nama Manajer',
  'No HP',
  'Email',
  'Babinsa/Mandor',
  '% Progress Gerai (sumber)',
  'Gerai Operasi (sumber)',
  'Status Outlet Survey (sumber)',
  'Outlet LPG Operasi (sumber)',
  'Agen Penyalur (sumber)',
  'Agen Cocok Master',
  'Survey Status',
  'Survey Hasil',
  'Survey Tgl',
  'Lat Survey',
  'Lng Survey',
  'Operasional Status',
  'Operasional Tgl',
  'Agen SoldTo',
  'Agen Nama',
  'Agen Status',
  'Agen Kesiapan %',
  'Outlet Status',
  'Outlet Tgl',
  'Outlet Kesiapan %',
  'Jml Lampiran',
  'Update Terakhir',
  'Diupdate Oleh',
  'No KTP Manajer',
  'Kode Pos',
  'DDMS Status',
  'DDMS No Registrasi',
  'DDMS Tgl Registrasi',
  'Prioritas 2026',
  'Status Prioritas',
  'PIC Agrinas',
  'Kodim',
  'DDMS Status Approval',
  'DDMS Qty Kontrak',
  'DDMS Tipe Bayar',
  'DDMS RT',
  'DDMS RW',
  'DDMS NIB',
  'DDMS No Rekening',
  'DDMS Bank',
  'DDMS Nama Akun Bank',
  'Agen Sebelumnya',
  'Agen Diubah',
  'Stok MAP',
  'Stok MAP Tgl',
  'Stok MAP Oleh',
  'Cek Status Tgl',
];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const pad = (n, w) => String(n).padStart(w, '0');

/** n lokasi di 2 provinsi / 4 kab / 8 kec; 2 regional, 2 SAM, 4 SBM; 6 agen */
function buildFixture(opts) {
  const n = (opts && opts.n) || 60,
    R = rng((opts && opts.seed) || 7);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const prov = [
    ['11', 'ACEH'],
    ['32', 'JAWA BARAT'],
  ];
  const kab = [
    ['11.01', '11', 'KAB. ACEH SELATAN'],
    ['11.02', '11', 'KAB. ACEH TENGGARA'],
    ['32.01', '32', 'KAB. BOGOR'],
    ['32.02', '32', 'KAB. SUKABUMI'],
  ];
  const kec = [],
    desa = [],
    kodepos = [],
    refDdms = [];
  kab.forEach((k, i) => {
    for (let j = 1; j <= 2; j++) kec.push([k[0] + '.' + pad(j, 2), k[0], 'KEC ' + (i * 2 + j)]);
  });
  kec.forEach((c, i) => {
    for (let j = 1; j <= 4; j++) {
      const kd = c[0] + '.' + (2000 + j);
      desa.push([kd, c[0], 'DESA ' + (i * 4 + j), j % 2 ? 'Desa' : 'Kelurahan']);
      kodepos.push([kd, String(23000 + i * 10 + j), 'BPS']);
      refDdms.push([kd, 1, prov[0][1], 10 + i, 'KAB', 100 + i, c[2], 1000 + i * 4 + j, 'DESA ' + (i * 4 + j), 'Cocok']);
    }
  });
  const org = {
    11: ['R1 Sumbagut', 'SAM Aceh', ['SBM Aceh Selatan', 'SBM Aceh Tenggara']],
    32: ['R3 JBB', 'SAM Bogor', ['SBM Bogor', 'SBM Sukabumi']],
  };
  const agen = [];
  kab.forEach((k, i) => {
    for (let j = 1; j <= (i < 2 ? 1 : 2); j++)
      agen.push([String(100000 + i * 10 + j), 'PT AGEN ' + k[2].replace('KAB. ', '') + ' ' + j, k[0], k[2], k[2]]);
  });
  const rows = [KDKMP_COLS];
  for (let i = 1; i <= n; i++) {
    const d = desa[(i - 1) % desa.length],
      c = kec.find((x) => x[0] === d[1]),
      k = kab.find((x) => x[0] === c[1]),
      p = prov.find((x) => x[0] === k[1]);
    const o = org[p[0]],
      sbm = o[2][kab.indexOf(k) % 2];
    const r = {};
    KDKMP_COLS.forEach((h) => {
      r[h] = '';
    });
    Object.assign(r, {
      ID: 'KDK' + pad(i, 5),
      'Internal ID': '100.' + pad(i, 3) + '.000.001',
      'NIK Koperasi': 'kdkmp_' + d[2].toLowerCase().replace(/\s/g, '_') + '_' + i,
      'Nama Koperasi': 'KOPERASI DESA MERAH PUTIH ' + d[2],
      'Kode Desa': d[0],
      Provinsi: p[1],
      'Kab/Kota': k[2],
      Kecamatan: c[2],
      'Desa/Kel': d[2],
      'Status Wilayah': i % 17 === 0 ? 'Perlu verifikasi (kemiripan nama)' : 'Sesuai (kode & nama)',
      'Wilayah Asal': p[1] + ' / ' + k[2],
      Alamat: 'Jl. Contoh No ' + i,
      Latitude: -6 - R(),
      Longitude: 106 + R(),
      'Status Koordinat': 'OK',
      Regional: o[0],
      SAM: o[1],
      SBM: sbm,
      'Nama Manajer': 'Manajer ' + i,
      'No HP': '0812' + pad(i, 8),
      Email: 'mgr' + i + '@kop.test',
      'Babinsa/Mandor': 'Babinsa ' + i,
      '% Progress Gerai (sumber)': Math.round(R() * 100),
      'Kode Pos': kodepos[(i - 1) % kodepos.length][1],
      'Prioritas 2026': i % 3 ? 'Ya' : '',
      'Status Prioritas': i % 3 ? pick(['Ya', 'Data Siap OPS (CC)']) : '',
    });
    if (i % 2 === 0)
      Object.assign(r, {
        'Survey Status': 'Selesai',
        'Survey Hasil': pick(['Layak', 'Layak Bersyarat', 'Tidak Layak']),
        'Survey Tgl': '2026-11-' + pad(1 + (i % 28), 2),
      });
    if (i % 4 === 0)
      Object.assign(r, {
        'Operasional Status': pick(['Operasional', 'Belum Operasional']),
        'Operasional Tgl': '2026-11-' + pad(1 + (i % 28), 2),
      });
    const ag = agen.filter((a) => a[2] === k[0]);
    if (i % 3 !== 1)
      Object.assign(r, {
        'Agen SoldTo': ag[i % ag.length][0],
        'Agen Nama': ag[i % ag.length][1],
        'Agen Status': i % 2 ? 'Rencana' : 'Ditugaskan',
        'Agen Cocok Master': 'Dipilih dari master (aplikasi)',
      });
    if (i % 5 === 0)
      Object.assign(r, {
        'Outlet Status':
          i % 10 === 0 ? 'Sudah Operasional' : pick(['Belum Siap', 'Siap Beroperasi', 'Sudah Penyaluran']),
        'Outlet Kesiapan %': pick([0, 17, 50, 100]),
        'Agen Kesiapan %': pick([0, 17, 50, 100]),
      });
    if (i % 6 === 0) Object.assign(r, { 'DDMS Status': 'Sudah terdaftar', 'DDMS No Registrasi': String(9000000 + i) });
    if (i % 7 === 0)
      Object.assign(r, {
        'Stok MAP': Math.round(R() * 200),
        'Stok MAP Tgl': '2026-11-28',
        'Stok MAP Oleh': 'Unggah oleh Pusat',
      });
    if (i % 2 === 0)
      Object.assign(r, {
        'Update Terakhir': '2026-12-0' + (1 + (i % 8)) + ' 10:' + pad(i % 60, 2) + ':00',
        'Diupdate Oleh': 'Petugas ' + (i % 5),
      });
    rows.push(KDKMP_COLS.map((h) => r[h]));
  }
  const users = [
    ['Email', 'Nama', 'Jabatan', 'Role', 'Cakupan', 'Status', 'Dibuat', 'Login Terakhir', 'Diubah Oleh', 'Pjs SBM'],
    ['pusat@kdkmp.test', 'Admin Pusat', 'Admin', 'Pusat', 'Semua', 'Aktif', '2026-10-01 08:00:00', '', '', ''],
    [
      'region@kdkmp.test',
      'Admin R1',
      'Region Mgr',
      'Region',
      'R1 Sumbagut',
      'Aktif',
      '2026-10-01 08:00:00',
      '',
      '',
      '',
    ],
    ['sam@kdkmp.test', 'SAM Aceh', 'SAM', 'SAM', 'SAM Aceh', 'Aktif', '2026-10-01 08:00:00', '', '', ''],
    ['sbm@kdkmp.test', 'SBM Bogor', 'SBM', 'SBM', 'SBM Bogor', 'Aktif', '2026-10-01 08:00:00', '', '', 'SBM Sukabumi'],
    ['agen@kdkmp.test', 'Agen Satu', 'Agen', 'Agen', agen[0][0], 'Aktif', '2026-10-01 08:00:00', '', '', ''],
    [
      'mgr@kdkmp.test',
      'Manager Kop',
      'Manager KDKMP',
      'Manager',
      'KDK00002;KDK00004',
      'Aktif',
      '2026-10-01 08:00:00',
      '',
      '',
      '',
    ],
    ['off@kdkmp.test', 'Nonaktif', 'x', 'SAM', 'SAM Bogor', 'Nonaktif', '2026-10-01 08:00:00', '', '', ''],
  ];
  const sheets = [
    { name: 'KDKMP', rows },
    { name: 'Users', rows: users },
    {
      name: 'Agen',
      rows: [['SoldTo', 'Nama Agen', 'Kode Kab', 'Kab/Kota Kepmendagri', 'Kab/Kota (sumber)']].concat(agen),
    },
    { name: 'Wil_Prov', rows: [['kode', 'nama']].concat(prov) },
    { name: 'Wil_Kab', rows: [['kode', 'kode_prov', 'nama']].concat(kab) },
    { name: 'Wil_Kec', rows: [['kode', 'kode_kab', 'nama']].concat(kec) },
    { name: 'Wil_Desa', rows: [['kode', 'kode_kec', 'nama', 'jenis']].concat(desa) },
    { name: 'Wil_KodePos', rows: [['kode_desa', 'kode_pos', 'sumber']].concat(kodepos) },
    {
      name: 'Ref_DDMS',
      rows: [['kode_desa', 'id_prov', 'prov', 'id_kab', 'kab', 'id_kec', 'kec', 'id_kel', 'kel', 'cocok']].concat(
        refDdms,
      ),
    },
    {
      name: 'Ref_DDMS_Wilayah',
      rows: [['kode_kab', 'id_wilayah_agen', 'wilayah_agen', 'kab_kepmendagri']].concat(
        kab.map((k, i) => [k[0], 500 + i, 'WIL ' + k[2], k[2]]),
      ),
    },
    {
      name: 'Ref_DDMS_Prov',
      rows: [
        ['ID', 'Provinsi'],
        [1, 'ACEH'],
        [2, 'JAWA BARAT'],
      ],
    },
    {
      name: 'Ref_DDMS_Bank',
      rows: [
        ['ID', 'Nama Bank'],
        [1, 'BANK MANDIRI'],
        [2, 'BRI'],
      ],
    },
  ];
  return {
    data: { books: [{ id: 'MAIN', title: 'Tracker KDKMP', main: true, sheets }] },
    props: { AUTH_SALT: 'salt-uji', SS_ID: 'MAIN', IDX_KEY_SECRET: 'idx-uji' },
    agen,
    users,
  };
}

module.exports = { buildFixture, KDKMP_COLS };
