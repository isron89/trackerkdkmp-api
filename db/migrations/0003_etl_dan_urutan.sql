-- 0003 Pendukung migrasi data (ETL gas_row -> tabel) dan port method lama.
--
-- 1. urut  : urutan baris seperti di sheet. Banyak fungsi lama mengembalikan data
--            sesuai urutan baris sheet (daftar pengguna, daftar PO, index lokasi).
-- 2. extra : kunci JSON yang tidak dikenal di Pengiriman/Lampiran tetap disimpan
--            (ETL lossless; ETL balik bisa membentuk JSON yang sama).
-- 3. gcs_file / gcs_folder / app_prop : pengganti gas_file, gas_folder, gas_prop.
-- 4. arsip_kolom : kolom sheet yang tidak dikenal skema (P-05) disimpan per baris.

CREATE SEQUENCE urut_seq START 1000000000;

ALTER TABLE kdkmp              ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE po                 ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE agen               ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE agen_profil        ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE users              ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE config             ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE simelon            ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE stok_tindak_lanjut ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE map_harian_meta    ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE map_rekap_bulanan  ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE sessions           ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE wil_prov           ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE wil_kab            ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE wil_kec            ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE wil_desa           ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE wil_kodepos        ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE ref_ddms           ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE ref_ddms_wilayah   ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE ref_ddms_prov      ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');
ALTER TABLE ref_ddms_bank      ADD COLUMN urut bigint NOT NULL DEFAULT nextval('urut_seq');

CREATE INDEX kdkmp_urut_idx ON kdkmp (urut);
CREATE INDEX po_urut_idx    ON po (urut);
CREATE INDEX users_urut_idx ON users (urut);

ALTER TABLE po_pengiriman ADD COLUMN extra jsonb;
ALTER TABLE po_lampiran   ADD COLUMN extra jsonb;

-- Lampiran (isi file di Cloud Storage: objek files/<id>) — pengganti gas_file
CREATE TABLE gcs_file (
  id      text PRIMARY KEY,
  name    text,
  mime    text,
  size    bigint,
  folder  text,
  created timestamptz,
  trashed boolean NOT NULL DEFAULT false
);
CREATE INDEX gcs_file_folder_idx ON gcs_file (folder);

CREATE TABLE gcs_folder (id text PRIMARY KEY, name text, parent text);
CREATE INDEX gcs_folder_parent_idx ON gcs_folder (parent, name);

-- Script Properties lain (id folder, SIMELON_*, dsb.) — disimpan apa adanya
CREATE TABLE app_prop (k text PRIMARY KEY, v text);

-- kolom sheet yang tidak dikenal skema: {kolom: nilai} per baris sheet
CREATE TABLE arsip_kolom (sheet text NOT NULL, idx integer NOT NULL, data jsonb NOT NULL, PRIMARY KEY (sheet, idx));

-- JSON log disimpan sebagai `json` (bukan jsonb) (ETL balik per sel = 0 selisih).
ALTER TABLE log_transaksi  ALTER COLUMN json  TYPE json USING json::json;
ALTER TABLE log_pengecekan ALTER COLUMN json  TYPE json USING json::json;
ALTER TABLE log_pengecekan ALTER COLUMN kolom DROP DEFAULT;
ALTER TABLE log_pengecekan ALTER COLUMN kolom TYPE json USING kolom::json;
ALTER TABLE log_pengecekan ALTER COLUMN kolom SET DEFAULT '{}'::json;

-- ---------------------------------------------------------------------------
-- Kolom JSON di sheet disimpan sebagai `json` (ADR-004).
-- Reason: kode lama selalu mengurai JSON ini di aplikasi (parseKirim_,
-- parseLamp_, jsonArr_), isi item bisa memuat kunci tambahan, dan ETL balik harus
-- 0 selisih. Kebutuhan query dipenuhi oleh VIEW di bawah.
DROP TABLE po_pengiriman;
DROP TABLE po_lampiran;
DROP TABLE map_harian;
DROP TABLE map_bulanan;

ALTER TABLE po ADD COLUMN lampiran json;     -- kolom "Lampiran"   {f_po:[ref], f_serah:[…], f_ba, f_tagih, f_bayar}
ALTER TABLE po ADD COLUMN pengiriman json;   -- kolom "Pengiriman" [{tgl, qty, ba, terima, waktu, penerima, f_serah, f_ba, n}]

ALTER TABLE map_harian_meta ADD COLUMN data json;     -- [[tgl, terima, salur, stok], …]
ALTER TABLE map_harian_meta ADD COLUMN bulanan json;  -- [[yyyy-mm, terima, salur, stokAkhir, tglStok, hariData, hariKirim, mask], …]

CREATE VIEW v_po_pengiriman AS
SELECT p.po_id, p.kdkmp_id, (k.ord)::int AS n,
       NULLIF(k.item->>'tgl', '')       AS tgl,
       (NULLIF(k.item->>'qty', ''))::numeric AS qty,
       k.item->>'ba'                    AS ba,
       COALESCE((k.item->>'terima')::boolean, false) AS terima,
       NULLIF(k.item->>'waktu', '')     AS waktu,
       k.item->>'penerima'              AS penerima
FROM po p, LATERAL json_array_elements(CASE WHEN json_typeof(p.pengiriman) = 'array' THEN p.pengiriman ELSE '[]'::json END)
     WITH ORDINALITY AS k(item, ord);

CREATE VIEW v_po_lampiran AS
SELECT p.po_id, p.kdkmp_id, j.key AS jenis, (f.ord)::int AS urutan,
       f.ref->>'fileId' AS file_id, f.ref->>'name' AS name, f.ref->>'mime' AS mime,
       f.ref->>'ts' AS ts, f.ref->>'waktu' AS waktu
FROM po p,
     LATERAL json_each(CASE WHEN json_typeof(p.lampiran) = 'object' THEN p.lampiran ELSE '{}'::json END) AS j(key, value),
     LATERAL json_array_elements(CASE WHEN json_typeof(j.value) = 'array' THEN j.value ELSE '[]'::json END) WITH ORDINALITY AS f(ref, ord);

CREATE VIEW v_map_harian AS
SELECT m.kdkmp_id, (d.v->>0) AS tgl, (d.v->>1)::numeric AS penerimaan, (d.v->>2)::numeric AS penyaluran,
       NULLIF(d.v->>3, '')::numeric AS stok_akhir
FROM map_harian_meta m, LATERAL json_array_elements(CASE WHEN json_typeof(m.data) = 'array' THEN m.data ELSE '[]'::json END) AS d(v);
