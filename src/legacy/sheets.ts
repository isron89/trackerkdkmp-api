/**
 * Pemetaan sheet aplikasi lama = tabel PostgreSQL.
 *
 * Satu definisi dipakai di tiga tempat:
 *   1. ETL (gas_row -> tabel)              : src/etl
 *   2. repositori port method lama        : baris tabel -> objek ber-key header sheet
 *   3. rekonsiliasi (ETL balik per sel)   : src/etl/reconcile.ts
 *
 * Jenis kolom:
 *   t  teks (kolom kode selalu teks, E-05)    n  angka desimal     i  bilangan bulat
 *   d  tanggal 'yyyy-MM-dd'                   ts waktu WIB 'yyyy-MM-dd HH:mm:ss'
 *   tsm waktu WIB tanpa detik 'yyyy-MM-dd HH:mm' (isian form: waktu serah terima)
 *   ya 'Ya' = true (E-06)                     j  teks JSON = jsonb
 */
export type Kind = 't' | 'n' | 'i' | 'd' | 'ts' | 'tsm' | 'ya' | 'j';

export interface ColDef {
  /** nama kolom di sheet (header baris 1), persis */
  h: string;
  /** nama kolom di tabel */
  c: string;
  k: Kind;
}

export interface SheetDef {
  sheet: string;
  table: string;
  /** buku tempat sheet berada di aplikasi lama (Code.gs BOOK_REF_ / BOOK_LOG_) */
  book: 'MAIN' | 'REF' | 'LOG';
  cols: ColDef[];
  /** kolom kunci unik (untuk deteksi ganda & delta) */
  key?: string[];
  /** tabel memakai kolom urut (urutan baris sheet) */
  urut?: boolean;
  /** tabel memakai id bigserial (urutan = id) */
  serial?: boolean;
  /** kolom tabel yang NOT NULL (baris tanpa nilai -> ditolak) */
  required?: string[];
}

const col = (h: string, c: string, k: Kind = 't'): ColDef => ({ h, c, k });

export const KDKMP: SheetDef = {
  sheet: 'KDKMP',
  table: 'kdkmp',
  book: 'MAIN',
  urut: true,
  key: ['id'],
  required: ['id', 'nama_koperasi'],
  cols: [
    col('ID', 'id'),
    col('Internal ID', 'internal_id'),
    col('NIK Koperasi', 'nik_koperasi'),
    col('Nama Koperasi', 'nama_koperasi'),
    col('Kode Desa', 'kode_desa'),
    col('Provinsi', 'provinsi'),
    col('Kab/Kota', 'kab_kota'),
    col('Kecamatan', 'kecamatan'),
    col('Desa/Kel', 'desa_kel'),
    col('Status Wilayah', 'status_wilayah'),
    col('Wilayah Asal', 'wilayah_asal'),
    col('Alamat', 'alamat'),
    col('Latitude', 'latitude', 'n'),
    col('Longitude', 'longitude', 'n'),
    col('Status Koordinat', 'status_koordinat'),
    col('Regional', 'regional'),
    col('SAM', 'sam'),
    col('SBM', 'sbm'),
    col('Nama Manajer', 'nama_manajer'),
    col('No HP', 'no_hp'),
    col('Email', 'email'),
    col('Babinsa/Mandor', 'babinsa_mandor'),
    col('% Progress Gerai (sumber)', 'progress_gerai_sumber', 'n'),
    col('Gerai Operasi (sumber)', 'gerai_operasi_sumber'),
    col('Status Outlet Survey (sumber)', 'status_outlet_survey_sumber'),
    col('Outlet LPG Operasi (sumber)', 'outlet_lpg_operasi_sumber'),
    col('Agen Penyalur (sumber)', 'agen_penyalur_sumber'),
    col('Agen Cocok Master', 'agen_cocok_master'),
    col('Survey Status', 'survey_status'),
    col('Survey Hasil', 'survey_hasil'),
    col('Survey Tgl', 'survey_tgl', 'd'),
    col('Lat Survey', 'lat_survey', 'n'),
    col('Lng Survey', 'lng_survey', 'n'),
    col('Operasional Status', 'operasional_status'),
    col('Operasional Tgl', 'operasional_tgl', 'd'),
    col('Agen SoldTo', 'agen_soldto'),
    col('Agen Nama', 'agen_nama'),
    col('Agen Status', 'agen_status'),
    col('Agen Kesiapan %', 'agen_kesiapan_pct', 'i'),
    col('Outlet Status', 'outlet_status'),
    col('Outlet Tgl', 'outlet_tgl', 'd'),
    col('Outlet Kesiapan %', 'outlet_kesiapan_pct', 'i'),
    col('Jml Lampiran', 'jml_lampiran', 'i'),
    col('Update Terakhir', 'update_terakhir', 'ts'),
    col('Diupdate Oleh', 'diupdate_oleh'),
    col('No KTP Manajer', 'no_ktp_manajer'),
    col('Kode Pos', 'kode_pos'),
    col('DDMS Status', 'ddms_status'),
    col('DDMS No Registrasi', 'ddms_no_registrasi'),
    col('DDMS Tgl Registrasi', 'ddms_tgl_registrasi', 'd'),
    col('Prioritas 2026', 'prioritas_2026'),
    col('Status Prioritas', 'status_prioritas'),
    col('PIC Agrinas', 'pic_agrinas'),
    col('Kodim', 'kodim'),
    col('DDMS Status Approval', 'ddms_status_approval'),
    col('DDMS Qty Kontrak', 'ddms_qty_kontrak', 'i'),
    col('DDMS Tipe Bayar', 'ddms_tipe_bayar'),
    col('DDMS RT', 'ddms_rt'),
    col('DDMS RW', 'ddms_rw'),
    col('DDMS NIB', 'ddms_nib'),
    col('DDMS No Rekening', 'ddms_no_rekening'),
    col('DDMS Bank', 'ddms_bank'),
    col('DDMS Nama Akun Bank', 'ddms_nama_akun_bank'),
    col('Agen Sebelumnya', 'agen_sebelumnya'),
    col('Agen Diubah', 'agen_diubah', 'ts'),
    col('Stok MAP', 'stok_map', 'i'),
    col('Stok MAP Tgl', 'stok_map_tgl', 'd'),
    col('Stok MAP Oleh', 'stok_map_oleh'),
    col('Cek Status Tgl', 'cek_status_tgl', 'd'),
  ],
};

/** Transaksi: Lampiran & Pengiriman disimpan di kolom json (ADR-004) */
export const TRANSAKSI: SheetDef = {
  sheet: 'Transaksi',
  table: 'po',
  book: 'MAIN',
  urut: true,
  key: ['po_id'],
  required: ['po_id', 'kdkmp_id', 'no_po', 'qty_po', 'status_kirim', 'status_tagih', 'status_bayar', 'tahap'],
  cols: [
    col('PO ID', 'po_id'),
    col('ID KDKMP', 'kdkmp_id'),
    col('Nama Koperasi', 'nama_koperasi'),
    col('SAM', 'sam'),
    col('SBM', 'sbm'),
    col('Kab/Kota', 'kab_kota'),
    col('Agen SoldTo', 'agen_soldto'),
    col('Agen Nama', 'agen_nama'),
    col('No PO', 'no_po'),
    col('Tgl PO', 'tgl_po', 'd'),
    col('Qty PO', 'qty_po', 'i'),
    col('Nilai PO', 'nilai_po', 'n'),
    col('Status Kirim', 'status_kirim'),
    col('Tgl Kirim', 'tgl_kirim', 'd'),
    col('Qty Kirim', 'qty_kirim', 'i'),
    col('No BA Penyerahan', 'no_ba_penyerahan'),
    col('Diterima KDKMP', 'diterima_kdkmp'),
    col('Status Tagih', 'status_tagih'),
    col('Tgl Tagih', 'tgl_tagih', 'd'),
    col('No Invoice', 'no_invoice'),
    col('Nilai Tagihan', 'nilai_tagihan', 'n'),
    col('Status Bayar', 'status_bayar'),
    col('Tgl Bayar', 'tgl_bayar', 'd'),
    col('Nilai Bayar', 'nilai_bayar', 'n'),
    col('Ref Bayar', 'ref_bayar'),
    col('Tahap', 'tahap', 'i'),
    col('Batal', 'batal', 'ya'),
    col('Catatan', 'catatan'),
    col('Dibuat', 'dibuat', 'ts'),
    col('Dibuat Oleh', 'dibuat_oleh'),
    col('Update', 'update', 'ts'),
    col('Update Oleh', 'update_oleh'),
    col('Waktu Serah Terima', 'waktu_serah_terima', 'tsm'),
    col('Penerima KDKMP', 'penerima_kdkmp'),
    col('Lampiran', 'lampiran', 'j'),
    col('Jenis Dok', 'jenis_dok'),
    col('Batch', 'batch'),
    col('Kategori', 'kategori'),
    col('Tgl Kirim Rencana', 'tgl_kirim_rencana', 'd'),
    col('Sumber', 'sumber'),
    col('Pengiriman', 'pengiriman', 'j'),
    col('Agen Sebelumnya', 'agen_sebelumnya'),
    col('Agen Diubah', 'agen_diubah', 'ts'),
    col('Tabung Perdana', 'tabung_perdana'),
    col('Qty Tabung Perdana', 'qty_tabung_perdana', 'i'),
    col('Ket Tabung', 'ket_tabung'),
  ],
};
/** urutan kolom sheet Transaksi persis TRX.COLS (Trx.gs:14), termasuk 2 kolom JSON */
export const TRX_COLS = [
  'PO ID',
  'ID KDKMP',
  'Nama Koperasi',
  'SAM',
  'SBM',
  'Kab/Kota',
  'Agen SoldTo',
  'Agen Nama',
  'No PO',
  'Tgl PO',
  'Qty PO',
  'Nilai PO',
  'Status Kirim',
  'Tgl Kirim',
  'Qty Kirim',
  'No BA Penyerahan',
  'Diterima KDKMP',
  'Status Tagih',
  'Tgl Tagih',
  'No Invoice',
  'Nilai Tagihan',
  'Status Bayar',
  'Tgl Bayar',
  'Nilai Bayar',
  'Ref Bayar',
  'Tahap',
  'Batal',
  'Catatan',
  'Dibuat',
  'Dibuat Oleh',
  'Update',
  'Update Oleh',
  'Waktu Serah Terima',
  'Penerima KDKMP',
  'Lampiran',
  'Jenis Dok',
  'Batch',
  'Kategori',
  'Tgl Kirim Rencana',
  'Sumber',
  'Pengiriman',
  'Agen Sebelumnya',
  'Agen Diubah',
  'Tabung Perdana',
  'Qty Tabung Perdana',
  'Ket Tabung',
] as const;

export const USERS: SheetDef = {
  sheet: 'Users',
  table: 'users',
  book: 'MAIN',
  urut: true,
  key: ['email'],
  required: ['email', 'role', 'status'],
  cols: [
    col('Email', 'email'),
    col('Nama', 'nama'),
    col('Jabatan', 'jabatan'),
    col('Role', 'role'),
    col('Cakupan', 'cakupan'),
    col('Status', 'status'),
    col('Dibuat', 'dibuat', 'ts'),
    col('Login Terakhir', 'login_terakhir', 'ts'),
    col('Diubah Oleh', 'diubah_oleh'),
    col('Pjs SBM', 'pjs_sbm'),
  ],
};

export const AGEN: SheetDef = {
  sheet: 'Agen',
  table: 'agen',
  book: 'MAIN',
  urut: true,
  key: ['soldto'],
  required: ['soldto', 'nama_agen'],
  cols: [
    col('SoldTo', 'soldto'),
    col('Nama Agen', 'nama_agen'),
    col('Kode Kab', 'kode_kab'),
    col('Kab/Kota Kepmendagri', 'kab_kota_kepmendagri'),
    col('Kab/Kota (sumber)', 'kab_kota_sumber'),
  ],
};

export const PROFIL_AGEN: SheetDef = {
  sheet: 'Profil_Agen',
  table: 'agen_profil',
  book: 'MAIN',
  urut: true,
  key: ['soldto'],
  required: ['soldto'],
  cols: [
    col('SoldTo', 'soldto'),
    col('Nama Agen', 'nama_agen'),
    col('Alamat', 'alamat'),
    col('Kota', 'kota'),
    col('Telepon', 'telepon'),
    col('Email', 'email'),
    col('Penanggung Jawab', 'penanggung_jawab'),
    col('Jabatan', 'jabatan'),
    col('PIC', 'pic'),
    col('HP PIC', 'hp_pic'),
    col('Bank', 'bank'),
    col('No Rekening', 'no_rekening'),
    col('Atas Nama Rekening', 'atas_nama_rekening'),
    col('NPWP', 'npwp'),
    col('Update', 'update', 'ts'),
    col('Update Oleh', 'update_oleh'),
  ],
};

export const CONFIG: SheetDef = {
  sheet: 'Config',
  table: 'config',
  book: 'MAIN',
  urut: true,
  key: ['kunci'],
  required: ['kunci'],
  cols: [col('Kunci', 'kunci'), col('Nilai', 'nilai'), col('Keterangan', 'keterangan')],
};

export const LAMPIRAN: SheetDef = {
  sheet: 'Lampiran',
  table: 'files',
  book: 'MAIN',
  serial: true,
  required: ['timestamp', 'file_id'],
  cols: [
    col('Timestamp', 'timestamp', 'ts'),
    col('ID', 'kdkmp_id'),
    col('Form', 'form'),
    col('Field', 'field'),
    col('Nama File', 'nama_file'),
    col('File ID', 'file_id'),
    col('URL', 'url'),
    col('Mime', 'mime'),
    col('Petugas', 'petugas'),
  ],
};

export const RIWAYAT_AGEN: SheetDef = {
  sheet: 'Riwayat_Agen',
  table: 'riwayat_agen',
  book: 'MAIN',
  serial: true,
  required: ['waktu'],
  cols: [
    col('Waktu', 'waktu', 'ts'),
    col('ID KDKMP', 'kdkmp_id'),
    col('Nama Koperasi', 'nama_koperasi'),
    col('SBM', 'sbm'),
    col('SoldTo Awal', 'soldto_awal'),
    col('Agen Awal', 'agen_awal'),
    col('SoldTo Baru', 'soldto_baru'),
    col('Agen Baru', 'agen_baru'),
    col('Sumber', 'sumber'),
    col('Keterangan', 'keterangan'),
    col('Oleh', 'oleh'),
  ],
};

export const RIWAYAT_PRIORITAS: SheetDef = {
  sheet: 'Riwayat_Prioritas',
  table: 'riwayat_prioritas',
  book: 'MAIN',
  serial: true,
  required: ['waktu'],
  cols: [
    col('Waktu', 'waktu', 'ts'),
    col('ID KDKMP', 'kdkmp_id'),
    col('Nama Koperasi', 'nama_koperasi'),
    col('SBM', 'sbm'),
    col('Aksi', 'aksi'),
    col('Sebelum', 'sebelum'),
    col('Sesudah', 'sesudah'),
    col('Alasan', 'alasan'),
    col('Oleh', 'oleh'),
  ],
};

export const RIWAYAT_SBM: SheetDef = {
  sheet: 'Riwayat_SBM',
  table: 'riwayat_sbm',
  book: 'MAIN',
  serial: true,
  required: ['waktu'],
  cols: [
    col('Waktu', 'waktu', 'ts'),
    col('ID KDKMP', 'kdkmp_id'),
    col('Nama Koperasi', 'nama_koperasi'),
    col('Kab/Kota', 'kab_kota'),
    col('Sebelum (Regional | SAM | SBM)', 'sebelum'),
    col('Sesudah (Regional | SAM | SBM)', 'sesudah'),
    col('Alasan', 'alasan'),
    col('Oleh', 'oleh'),
  ],
};

export const AUDIT: SheetDef = {
  sheet: 'Audit',
  table: 'audit',
  book: 'LOG',
  serial: true,
  required: ['timestamp'],
  cols: [
    col('Timestamp', 'timestamp', 'ts'),
    col('Email', 'email'),
    col('Petugas', 'petugas'),
    col('Aksi', 'aksi'),
    col('ID', 'kdkmp_id'),
    col('Detail', 'detail'),
  ],
};

export const LOG_TRANSAKSI: SheetDef = {
  sheet: 'Log_Transaksi',
  table: 'log_transaksi',
  book: 'LOG',
  serial: true,
  required: ['timestamp', 'json'],
  cols: [
    col('Timestamp', 'timestamp', 'ts'),
    col('PO ID', 'po_id'),
    col('ID KDKMP', 'kdkmp_id'),
    col('Petugas', 'petugas'),
    col('Email', 'email'),
    col('Tahap', 'tahap', 'i'),
    col('JSON', 'json', 'j'),
  ],
};

/** Log_Pengecekan: 7 kolom dasar; kolom datar sesudahnya (flatten_ form cek) disimpan di kolom jsonb `kolom` */
export const LOG_PENGECEKAN: SheetDef = {
  sheet: 'Log_Pengecekan',
  table: 'log_pengecekan',
  book: 'LOG',
  serial: true,
  required: ['timestamp', 'json'],
  cols: [
    col('Timestamp', 'timestamp', 'ts'),
    col('ID', 'kdkmp_id'),
    col('Nama Koperasi', 'nama_koperasi'),
    col('Kode Desa', 'kode_desa'),
    col('Petugas', 'petugas'),
    col('Email', 'email'),
    col('JSON', 'json', 'j'),
  ],
};

export const LOG_STATUS_MANAGER: SheetDef = {
  sheet: 'Log_Status_Manager',
  table: 'log_status_manager',
  book: 'LOG',
  serial: true,
  required: ['timestamp'],
  cols: [
    col('Timestamp', 'timestamp', 'ts'),
    col('ID', 'kdkmp_id'),
    col('Nama Koperasi', 'nama_koperasi'),
    col('Status Sebelum', 'status_sebelum'),
    col('Status Baru', 'status_baru'),
    col('Tgl Kondisi', 'tgl_kondisi', 'd'),
    col('Catatan', 'catatan'),
    col('Foto', 'foto'),
    col('Oleh', 'oleh'),
    col('Email', 'email'),
  ],
};

export const PDP_BACA: SheetDef = {
  sheet: 'PDP_Baca',
  table: 'pdp_baca',
  book: 'LOG',
  serial: true,
  required: ['email'],
  cols: [
    col('Email', 'email'),
    col('Nama', 'nama'),
    col('Role', 'role'),
    col('Versi', 'versi', 'i'),
    col('Waktu', 'waktu', 'ts'),
  ],
};

export const SESI: SheetDef = {
  sheet: 'Sesi',
  table: 'sessions',
  book: 'LOG',
  urut: true,
  key: ['key'],
  required: ['key', 'email', 'kedaluwarsa', 'metode'],
  cols: [
    col('Key', 'key'),
    col('Email', 'email'),
    col('Kedaluwarsa', 'kedaluwarsa', 'i'),
    col('Metode', 'metode'),
    col('Dibuat', 'dibuat', 'ts'),
  ],
};

/** MAP_Harian: Data & Bulanan disimpan di kolom json (ADR-004) */
export const MAP_HARIAN: SheetDef = {
  sheet: 'MAP_Harian',
  table: 'map_harian_meta',
  book: 'LOG',
  urut: true,
  key: ['kdkmp_id'],
  required: ['kdkmp_id'],
  cols: [
    col('ID KDKMP', 'kdkmp_id'),
    col('Data', 'data', 'j'),
    col('Tgl Awal', 'tgl_awal', 'd'),
    col('Tgl Akhir', 'tgl_akhir', 'd'),
    col('Diperbarui', 'diperbarui', 'ts'),
    col('Bulanan', 'bulanan', 'j'),
  ],
};
export const MAPH_COLS = ['ID KDKMP', 'Data', 'Tgl Awal', 'Tgl Akhir', 'Diperbarui', 'Bulanan'] as const;

export const MAP_REKAP_BULANAN: SheetDef = {
  sheet: 'MAP_Rekap_Bulanan',
  table: 'map_rekap_bulanan',
  book: 'LOG',
  urut: true,
  key: ['bulan', 'sbm'],
  required: ['bulan', 'sbm'],
  cols: [
    col('Bulan', 'bulan'),
    col('SBM', 'sbm'),
    col('Penerimaan', 'penerimaan', 'i'),
    col('Penyaluran', 'penyaluran', 'i'),
    col('Stok Akhir', 'stok_akhir', 'i'),
    col('Lokasi', 'lokasi', 'i'),
    col('Diperbarui', 'diperbarui', 'ts'),
  ],
};

export const SIMELON: SheetDef = {
  sheet: 'Simelon',
  table: 'simelon',
  book: 'MAIN',
  urut: true,
  key: ['kdkmp_id'],
  required: ['kdkmp_id'],
  cols: [
    col('ID KDKMP', 'kdkmp_id'),
    col('Nama KDKMP', 'nama_kdkmp'),
    col('ID Reg DDMS', 'id_reg_ddms'),
    col('Qty PO', 'qty_po', 'i'),
    col('H-1', 'h_1', 'i'),
    col('H-0', 'h_0', 'i'),
    col('H+1', 'h_plus_1', 'i'),
    col('Total Penyaluran', 'total_penyaluran', 'i'),
    col('Sisa', 'sisa', 'i'),
    col('Regional', 'regional'),
    col('SAM', 'sam'),
    col('SBM', 'sbm'),
  ],
};

export const STOK_TL: SheetDef = {
  sheet: 'Stok_TindakLanjut',
  table: 'stok_tindak_lanjut',
  book: 'MAIN',
  urut: true,
  key: ['kdkmp_id'],
  required: ['kdkmp_id'],
  cols: [
    col('ID KDKMP', 'kdkmp_id'),
    col('Tgl Reminder', 'tgl_reminder', 'd'),
    col('Tgl Kirim', 'tgl_kirim', 'd'),
    col('Qty Kirim', 'qty_kirim', 'i'),
    col('Catatan', 'catatan'),
    col('Oleh', 'oleh'),
    col('Diperbarui', 'diperbarui', 'ts'),
  ],
};

const ref = (sheet: string, table: string, cols: ColDef[], key: string[]): SheetDef => ({
  sheet,
  table,
  book: 'REF',
  urut: true,
  key,
  required: key,
  cols,
});

export const WIL_PROV = ref('Wil_Prov', 'wil_prov', [col('kode', 'kode'), col('nama', 'nama')], ['kode']);
export const WIL_KAB = ref(
  'Wil_Kab',
  'wil_kab',
  [col('kode', 'kode'), col('kode_prov', 'kode_prov'), col('nama', 'nama')],
  ['kode'],
);
export const WIL_KEC = ref(
  'Wil_Kec',
  'wil_kec',
  [col('kode', 'kode'), col('kode_kab', 'kode_kab'), col('nama', 'nama')],
  ['kode'],
);
export const WIL_DESA = ref(
  'Wil_Desa',
  'wil_desa',
  [col('kode', 'kode'), col('kode_kec', 'kode_kec'), col('nama', 'nama'), col('jenis', 'jenis')],
  ['kode'],
);
export const WIL_KODEPOS = ref(
  'Wil_KodePos',
  'wil_kodepos',
  [col('kode_desa', 'kode_desa'), col('kode_pos', 'kode_pos'), col('sumber', 'sumber')],
  ['kode_desa'],
);
export const REF_DDMS = ref(
  'Ref_DDMS',
  'ref_ddms',
  [
    col('kode_desa', 'kode_desa'),
    col('id_prov', 'id_prov', 'i'),
    col('prov', 'prov'),
    col('id_kab', 'id_kab', 'i'),
    col('kab', 'kab'),
    col('id_kec', 'id_kec', 'i'),
    col('kec', 'kec'),
    col('id_kel', 'id_kel', 'i'),
    col('kel', 'kel'),
    col('cocok', 'cocok'),
  ],
  ['kode_desa'],
);
export const REF_DDMS_WILAYAH = ref(
  'Ref_DDMS_Wilayah',
  'ref_ddms_wilayah',
  [
    col('kode_kab', 'kode_kab'),
    col('id_wilayah_agen', 'id_wilayah_agen', 'i'),
    col('wilayah_agen', 'wilayah_agen'),
    col('kab_kepmendagri', 'kab_kepmendagri'),
  ],
  ['kode_kab'],
);
export const REF_DDMS_PROV = ref(
  'Ref_DDMS_Prov',
  'ref_ddms_prov',
  [col('ID', 'id', 'i'), col('Provinsi', 'provinsi')],
  ['id'],
);
export const REF_DDMS_BANK = ref(
  'Ref_DDMS_Bank',
  'ref_ddms_bank',
  [col('ID', 'id', 'i'), col('Nama Bank', 'nama_bank')],
  ['id'],
);

/** semua sheet yang dimigrasi, urutan muat (induk sebelum anak / FK) */
export const SHEETS: SheetDef[] = [
  CONFIG,
  WIL_PROV,
  WIL_KAB,
  WIL_KEC,
  WIL_DESA,
  WIL_KODEPOS,
  REF_DDMS,
  REF_DDMS_WILAYAH,
  REF_DDMS_PROV,
  REF_DDMS_BANK,
  KDKMP,
  AGEN,
  PROFIL_AGEN,
  USERS,
  SESI,
  TRANSAKSI,
  LAMPIRAN,
  RIWAYAT_AGEN,
  RIWAYAT_PRIORITAS,
  RIWAYAT_SBM,
  AUDIT,
  LOG_TRANSAKSI,
  LOG_PENGECEKAN,
  LOG_STATUS_MANAGER,
  PDP_BACA,
  MAP_HARIAN,
  MAP_REKAP_BULANAN,
  SIMELON,
  STOK_TL,
];

/** sheet sisa impor (T-10) -> arsip_sheet (jsonb per baris), tidak dipakai aplikasi */
export const ARSIP_SHEETS = [
  'Arsip_Duplikat',
  'Tidak_dipakai',
  'PO',
  'Update_SoldTo',
  'Tidak_Ditemukan',
  'KDKMP_Tambahan',
  'Petunjuk',
  'DDMS',
  'Prioritas_2026',
  'PO_Awal',
  'Cek_PO',
  'Ringkasan_PO',
  'Cek_Wilayah',
  'Cek_Agen',
  'Info_Data',
  'Catatan',
];

/** header -> ColDef, cepat */
export function colIndex(def: SheetDef): Map<string, ColDef> {
  return new Map(def.cols.map((c) => [c.h, c]));
}
