-- 0001 Skema awal

CREATE TABLE kdkmp (
  id                         text PRIMARY KEY,              -- ID (KDK00001)
  internal_id                text,                          -- Internal ID (ddd.ddd.ddd.ddd)
  nik_koperasi               text,                          -- NIK Koperasi (kode Agrinas, mis. kdkmp_rema_kutapanjang)
  nama_koperasi              text NOT NULL,
  kode_desa                  text,                          -- Kode Desa (11.13.02.2011) -> wil_desa.kode
  provinsi                   text,
  kab_kota                   text,
  kecamatan                  text,
  desa_kel                   text,
  status_wilayah             text,
  wilayah_asal               text,
  alamat                     text,
  latitude                   double precision,
  longitude                  double precision,
  status_koordinat           text,
  regional                   text,
  sam                        text,
  sbm                        text,
  nama_manajer               text,
  no_hp                      text,
  email                      text,
  babinsa_mandor             text,
  progress_gerai_sumber      numeric,                       -- % Progress Gerai (sumber)
  gerai_operasi_sumber       text,
  status_outlet_survey_sumber text,
  outlet_lpg_operasi_sumber  text,
  agen_penyalur_sumber       text,
  agen_cocok_master          text,
  survey_status              text,                          -- 'Selesai' | NULL
  survey_hasil               text,                          -- Layak | Layak Bersyarat | Tidak Layak
  survey_tgl                 date,
  lat_survey                 double precision,
  lng_survey                 double precision,
  operasional_status         text,                          -- Operasional | Belum Operasional | Tutup Sementara | Tidak Ditemukan
  operasional_tgl            date,
  agen_soldto                text,
  agen_nama                  text,
  agen_status                text,                          -- Rencana | Ditugaskan | Siap Kirim | Sudah Kirim Perdana
  agen_kesiapan_pct          integer,
  outlet_status              text,                          -- TANPA CHECK (T-02)
  outlet_tgl                 date,
  outlet_kesiapan_pct        integer,
  jml_lampiran               integer,
  update_terakhir            timestamptz,
  diupdate_oleh              text,
  no_ktp_manajer             text,
  kode_pos                   text,
  ddms_status                text,
  ddms_no_registrasi         text,
  ddms_tgl_registrasi        date,
  prioritas_2026             text,                          -- 'Ya' | NULL
  status_prioritas           text,
  pic_agrinas                text,
  kodim                      text,
  ddms_status_approval       text,
  ddms_qty_kontrak           integer,
  ddms_tipe_bayar            text,
  ddms_rt                    text,
  ddms_rw                    text,
  ddms_nib                   text,
  ddms_no_rekening           text,
  ddms_bank                  text,
  ddms_nama_akun_bank        text,
  agen_sebelumnya            text,
  agen_diubah                timestamptz,
  stok_map                   integer,
  stok_map_tgl               date,
  stok_map_oleh              text,
  cek_status_tgl             date,
  row_version                integer NOT NULL DEFAULT 1
);
CREATE INDEX kdkmp_org_idx   ON kdkmp (regional, sam, sbm);
CREATE INDEX kdkmp_desa_idx  ON kdkmp (kode_desa);
CREATE INDEX kdkmp_agen_idx  ON kdkmp (agen_soldto);
CREATE UNIQUE INDEX kdkmp_ddms_noreg_uq ON kdkmp (lower(ddms_no_registrasi)) WHERE ddms_no_registrasi IS NOT NULL;  -- I-* (unik, case-insensitive)
CREATE INDEX kdkmp_nik_idx   ON kdkmp (nik_koperasi);

CREATE TABLE po (
  po_id               text PRIMARY KEY,                     -- PO ID (IMP-P47471 / PO26102709392486)
  kdkmp_id            text NOT NULL REFERENCES kdkmp(id),
  nama_koperasi       text,                                 -- salinan saat PO dibuat
  sam                 text,
  sbm                 text,
  kab_kota            text,
  agen_soldto         text,                                 -- boleh kosong (T-06)
  agen_nama           text,
  no_po               text NOT NULL,
  tgl_po              date,                                 -- boleh kosong (T-03)
  qty_po              integer NOT NULL CHECK (qty_po > 0),
  nilai_po            numeric(16,2),
  status_kirim        text NOT NULL CHECK (status_kirim IN ('Belum Dikirim','Dikirim Sebagian','Dikirim Lengkap')),
  tgl_kirim           date,
  qty_kirim           integer,
  no_ba_penyerahan    text,
  diterima_kdkmp      text CHECK (diterima_kdkmp IN ('Ya','Belum')),
  status_tagih        text NOT NULL CHECK (status_tagih IN ('Belum Ditagih','Sudah Ditagih')),
  tgl_tagih           date,
  no_invoice          text,
  nilai_tagihan       numeric(16,2),
  status_bayar        text NOT NULL CHECK (status_bayar IN ('Belum Dibayar','Dibayar Sebagian','Lunas')),
  tgl_bayar           date,
  nilai_bayar         numeric(16,2),
  ref_bayar           text,
  tahap               smallint NOT NULL CHECK (tahap BETWEEN 1 AND 4),   -- disimpan seperti sheet; = trxStage_
  batal               boolean NOT NULL DEFAULT false,       -- 'Ya' = true
  catatan             text,
  dibuat              timestamptz,
  dibuat_oleh         text,
  "update"            timestamptz,
  update_oleh         text,
  waktu_serah_terima  timestamptz,
  penerima_kdkmp      text,
  jenis_dok           text NOT NULL DEFAULT 'PO' CHECK (jenis_dok IN ('PO','RFQ')),
  batch               text,
  kategori            text,
  tgl_kirim_rencana   date,
  sumber              text,
  agen_sebelumnya     text,
  agen_diubah         timestamptz,
  tabung_perdana      text CHECK (tabung_perdana IN ('Pinjam','Beli')),
  qty_tabung_perdana  integer CHECK (qty_tabung_perdana >= 0),
  ket_tabung          text,
  row_version         integer NOT NULL DEFAULT 1,
  CONSTRAINT po_no_kdkmp_uq UNIQUE (no_po, kdkmp_id)        -- T-01: unik penuh, data dibersihkan sebelum ETL final
);
CREATE INDEX po_kdkmp_idx  ON po (kdkmp_id);
CREATE INDEX po_no_idx     ON po (no_po);
CREATE INDEX po_agen_idx   ON po (agen_soldto);
CREATE INDEX po_org_idx    ON po (sam, sbm);

-- kolom JSON "Pengiriman" -> satu baris per pengiriman (TRX-20..28)
CREATE TABLE po_pengiriman (
  po_id      text NOT NULL REFERENCES po(po_id) ON DELETE CASCADE,
  n          smallint NOT NULL,                             -- urutan (k.n)
  tgl        date,
  qty        integer NOT NULL CHECK (qty > 0),
  ba         text,
  terima     boolean NOT NULL DEFAULT false,
  waktu      timestamptz,
  penerima   text,
  PRIMARY KEY (po_id, n)
);

-- kolom JSON "Lampiran" (f_po, f_tagih, f_bayar) dan f_serah/f_ba per pengiriman
CREATE TABLE po_lampiran (
  po_id      text NOT NULL REFERENCES po(po_id) ON DELETE CASCADE,
  jenis      text NOT NULL CHECK (jenis IN ('f_po','f_serah','f_ba','f_tagih','f_bayar','f_do')),
  pengiriman_n smallint,                                    -- terisi untuk f_serah / f_ba
  file_id    text NOT NULL,
  name       text,
  url        text,
  mime       text,
  ts         timestamptz,
  waktu      timestamptz,                                   -- ref.waktu (opsional)
  urutan     smallint NOT NULL,
  PRIMARY KEY (po_id, jenis, file_id)
);

CREATE TABLE agen (
  soldto               text PRIMARY KEY,
  nama_agen            text NOT NULL,
  kode_kab             text,                                -- '11.01' (teks)
  kab_kota_kepmendagri text,
  kab_kota_sumber      text
);
CREATE INDEX agen_kab_idx ON agen (kode_kab);

CREATE TABLE agen_profil (
  soldto             text PRIMARY KEY,
  nama_agen          text, alamat text, kota text, telepon text, email text,
  penanggung_jawab   text, jabatan text, pic text, hp_pic text,
  bank text, no_rekening text, atas_nama_rekening text, npwp text,
  "update"           timestamptz, update_oleh text
);

CREATE TABLE users (
  email           text PRIMARY KEY,                         -- sudah dinormalisasi (lower, trim)
  nama            text, jabatan text,
  role            text NOT NULL CHECK (role IN ('Pusat','Region','SAM','SBM','Agen','Manager')),
  cakupan         text,
  status          text NOT NULL CHECK (status IN ('Aktif','Nonaktif')),
  dibuat          timestamptz,
  login_terakhir  timestamptz,
  diubah_oleh     text,
  pjs_sbm         text                                      -- teks asli (dipisah ';' / baris baru)
);
CREATE INDEX users_role_idx ON users (role, cakupan);

CREATE TABLE user_pin (                                     -- dari gas_prop 'PIN_<hash40>'
  pin_key  text PRIMARY KEY,                                -- 'PIN_' + hash_('pin|'+email).substring(0,40)
  data     jsonb NOT NULL                                   -- {s,h,f,lock,lk,t}
);

CREATE TABLE sessions (                                     -- sheet Sesi
  key         text PRIMARY KEY,                             -- 'S_' + hash_(token)
  email       text NOT NULL,
  kedaluwarsa bigint NOT NULL,                              -- epoch ms
  metode      text NOT NULL,                                -- 'otp' | 'pin'
  dibuat      timestamptz,
  dibuat_ms   bigint                                        -- s.t (dipakai PIN_RESET_MIN)
);
CREATE INDEX sessions_email_idx ON sessions (email);

CREATE TABLE app_secret (kunci text PRIMARY KEY, nilai text NOT NULL);   -- AUTH_SALT, IDX_KEY_SECRET
CREATE TABLE config (kunci text PRIMARY KEY, nilai text, keterangan text);

CREATE TABLE files (                                        -- sheet Lampiran
  id         bigserial PRIMARY KEY,
  timestamp  timestamptz NOT NULL,
  kdkmp_id   text,                                          -- kolom ID
  form       text,                                          -- cek | po | mgr | ...
  field      text,
  nama_file  text,
  file_id    text NOT NULL,                                 -- objek GCS files/<file_id>
  url        text,
  mime       text,
  petugas    text
);
CREATE INDEX files_file_id_idx ON files (file_id);
CREATE INDEX files_kdkmp_idx   ON files (kdkmp_id, form);

CREATE TABLE riwayat_agen (
  id bigserial PRIMARY KEY, waktu timestamptz NOT NULL, kdkmp_id text, nama_koperasi text, sbm text,
  soldto_awal text, agen_awal text, soldto_baru text, agen_baru text, sumber text, keterangan text, oleh text);
CREATE TABLE riwayat_prioritas (
  id bigserial PRIMARY KEY, waktu timestamptz NOT NULL, kdkmp_id text, nama_koperasi text, sbm text,
  aksi text, sebelum text, sesudah text, alasan text, oleh text);
CREATE TABLE riwayat_sbm (
  id bigserial PRIMARY KEY, waktu timestamptz NOT NULL, kdkmp_id text, nama_koperasi text, kab_kota text,
  sebelum text, sesudah text, alasan text, oleh text);      -- "Regional | SAM | SBM" teks asli

CREATE TABLE log_transaksi (
  id bigserial, timestamp timestamptz NOT NULL, po_id text, kdkmp_id text, petugas text, email text,
  tahap smallint, json jsonb NOT NULL, PRIMARY KEY (id, timestamp)) PARTITION BY RANGE (timestamp);

CREATE TABLE log_pengecekan (
  id bigserial, timestamp timestamptz NOT NULL, kdkmp_id text, nama_koperasi text, kode_desa text,
  petugas text, email text, json jsonb NOT NULL,
  kolom jsonb NOT NULL DEFAULT '{}',                        -- 50 kolom datar (tgl, pic_sesuai, ... ddms_tglreg)
  PRIMARY KEY (id, timestamp)) PARTITION BY RANGE (timestamp);

CREATE TABLE log_status_manager (
  id bigserial PRIMARY KEY, timestamp timestamptz NOT NULL, kdkmp_id text, nama_koperasi text,
  status_sebelum text, status_baru text, tgl_kondisi date, catatan text, foto text, oleh text, email text);

CREATE TABLE audit (
  id bigserial, timestamp timestamptz NOT NULL, email text, petugas text, aksi text, kdkmp_id text, detail text,
  PRIMARY KEY (id, timestamp)) PARTITION BY RANGE (timestamp);

CREATE TABLE pdp_baca (id bigserial PRIMARY KEY, email text NOT NULL, nama text, role text, versi integer, waktu timestamptz);

-- MAP_Harian.Data = [[tgl, penerimaan, penyaluran, stok], ...] per KDKMP -> satu baris per tanggal
CREATE TABLE map_harian (
  kdkmp_id    text NOT NULL REFERENCES kdkmp(id),
  tgl         date NOT NULL,
  penerimaan  integer NOT NULL DEFAULT 0,
  penyaluran  integer NOT NULL DEFAULT 0,
  stok_akhir  integer,
  PRIMARY KEY (kdkmp_id, tgl)
);
-- MAP_Harian.Bulanan = [[yyyy-mm, terima, salur, stokAkhir, tglStok, hariData, hariKirim, maskTanggal], ...] (Trx.gs:975)
CREATE TABLE map_bulanan (
  kdkmp_id    text NOT NULL REFERENCES kdkmp(id),
  bulan       text NOT NULL,                                -- 'yyyy-mm'
  terima      integer, salur integer, stok_akhir integer,
  tgl_stok    date,
  hari_data   integer, hari_kirim integer,
  mask_tanggal bigint,                                      -- bitmask tanggal yang punya data (nilai asli)
  PRIMARY KEY (kdkmp_id, bulan)
);
CREATE TABLE map_harian_meta (
  kdkmp_id text PRIMARY KEY REFERENCES kdkmp(id), tgl_awal date, tgl_akhir date, diperbarui timestamptz);
CREATE TABLE map_rekap_bulanan (
  bulan text NOT NULL, sbm text NOT NULL, penerimaan integer, penyaluran integer, stok_akhir integer, lokasi integer,
  diperbarui timestamptz, PRIMARY KEY (bulan, sbm));

CREATE TABLE simelon (                                      -- snapshot terakhir, diganti penuh tiap unggah (K-*)
  kdkmp_id text PRIMARY KEY, nama_kdkmp text, id_reg_ddms text, qty_po integer, h_1 integer, h_0 integer, h_plus_1 integer,
  total_penyaluran integer, sisa integer, regional text, sam text, sbm text);

CREATE TABLE stok_tindak_lanjut (
  kdkmp_id text PRIMARY KEY, tgl_reminder date, tgl_kirim date, qty_kirim integer, catatan text, oleh text, diperbarui timestamptz);

CREATE TABLE wil_prov   (kode text PRIMARY KEY, nama text NOT NULL);
CREATE TABLE wil_kab    (kode text PRIMARY KEY, kode_prov text NOT NULL, nama text NOT NULL);
CREATE TABLE wil_kec    (kode text PRIMARY KEY, kode_kab text NOT NULL, nama text NOT NULL);
CREATE TABLE wil_desa   (kode text PRIMARY KEY, kode_kec text NOT NULL, nama text NOT NULL, jenis text);
CREATE TABLE wil_kodepos(kode_desa text PRIMARY KEY, kode_pos text, sumber text);
CREATE TABLE ref_ddms   (kode_desa text PRIMARY KEY, id_prov integer, prov text, id_kab integer, kab text,
                         id_kec integer, kec text, id_kel integer, kel text, cocok text);
CREATE TABLE ref_ddms_wilayah (kode_kab text PRIMARY KEY, id_wilayah_agen integer, wilayah_agen text, kab_kepmendagri text);
CREATE TABLE ref_ddms_prov (id integer PRIMARY KEY, provinsi text);
CREATE TABLE ref_ddms_bank (id integer PRIMARY KEY, nama_bank text);

CREATE TABLE etl_run (id bigserial PRIMARY KEY, mulai timestamptz NOT NULL DEFAULT now(), selesai timestamptz,
                      sumber text, mode text, ringkasan jsonb);
CREATE TABLE etl_reject (id bigserial PRIMARY KEY, run_id bigint REFERENCES etl_run(id), sheet text, idx integer,
                         alasan text, data jsonb);
CREATE TABLE arsip_sheet (sheet text, idx integer, data jsonb, PRIMARY KEY (sheet, idx));

-- Partisi DEFAULT agar tabel log/audit bisa diisi sebelum partisi bulanan dibuat.
-- Partisi bulanan + retensi dibuat oleh job
CREATE TABLE log_transaksi_default  PARTITION OF log_transaksi  DEFAULT;
CREATE TABLE log_pengecekan_default PARTITION OF log_pengecekan DEFAULT;
CREATE TABLE audit_default          PARTITION OF audit          DEFAULT;
