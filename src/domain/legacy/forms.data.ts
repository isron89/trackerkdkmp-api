/**
 * dari Forms.gs aplikasi oleh scripts/gen-forms.mjs.
 * Skema form pengecekan, tahap, dan aturan tindak lanjut — data.
 */

import type { LegacyForms } from './forms.types.js';

export const FORMS_DATA: LegacyForms = {
  VER_FORMS: '2026-12-08.2',
  FORMS: {
    cek: {
      id: 'cek',
      title: 'Pengecekan Lokasi KDKMP',
      short: 'Pengecekan',
      icon: '📋',
      sheet: 'Log_Pengecekan',
      derived: ['tindak_lanjut'],
      sections: [
        {
          title: '1. Identitas & Lokasi',
          fields: [
            {
              key: 'tgl',
              type: 'date',
              label: 'Tanggal pengecekan',
              req: true,
              def: 'today',
            },
            {
              key: 'info_kop',
              type: 'info',
              label: 'Data KDKMP',
              src: [
                'Nama Koperasi',
                'Nama Manajer',
                'No HP',
                'Email',
                'Desa/Kel',
                'Kecamatan',
                'Kab/Kota',
                'Kode Pos',
                'Alamat',
              ],
            },
            {
              key: 'pic_sesuai',
              type: 'check',
              label: 'Nama, No HP & email manajer sesuai',
              def: true,
            },
            {
              key: 'pic_nama',
              type: 'text',
              label: 'Nama PIC (koreksi)',
              show: {
                key: 'pic_sesuai',
                eq: false,
              },
              req: true,
            },
            {
              key: 'pic_hp',
              type: 'tel',
              label: 'No HP PIC (koreksi)',
              show: {
                key: 'pic_sesuai',
                eq: false,
              },
              req: true,
            },
            {
              key: 'pic_email',
              type: 'text',
              label: 'Email manajer (koreksi, kosongkan bila tetap)',
              show: {
                key: 'pic_sesuai',
                eq: false,
              },
            },
            {
              key: 'wil_sesuai',
              type: 'check',
              label: 'Desa / kecamatan / kab-kota sesuai',
              def: true,
            },
            {
              key: 'wil_koreksi',
              type: 'wilayah',
              label: 'Wilayah yang benar (Kepmendagri 2025)',
              show: {
                key: 'wil_sesuai',
                eq: false,
              },
              req: true,
            },
            {
              key: 'alamat_sesuai',
              type: 'check',
              label: 'Alamat gerai sesuai',
              def: true,
            },
            {
              key: 'alamat_koreksi',
              type: 'text',
              label: 'Alamat gerai (koreksi)',
              show: {
                key: 'alamat_sesuai',
                eq: false,
              },
              req: true,
            },
            {
              key: 'gps',
              type: 'gps',
              label: 'Titik koordinat gerai',
            },
          ],
        },
        {
          title: '2. Survey Kelayakan Lokasi',
          fields: [
            {
              key: 'akses_truk',
              type: 'yesno',
              req: true,
              label: 'Akses jalan bisa dilalui truk LPG (Engkel / Colt Diesel)?',
              reasons: [
                'Lebar jalan < 3 meter',
                'Jembatan tidak kuat',
                'Tanjakan/turunan curam',
                'Jalan rusak berat / putus',
                'Hanya roda dua / perahu',
                'Ada portal / batas tonase',
              ],
            },
            {
              key: 'perkerasan',
              type: 'yesno',
              req: true,
              label: 'Jalan diperkeras (aspal/beton/makadam padat) & tidak rawan amblas?',
              reasons: ['Jalan tanah', 'Batu lepas', 'Rawan amblas / longsor', 'Berlumpur saat hujan'],
            },
            {
              key: 'bebas_banjir',
              type: 'yesno',
              req: true,
              label: 'Lokasi bebas dari rawan banjir?',
              reasons: [
                'Banjir musiman',
                'Dekat sungai / pantai (rob)',
                'Dataran rendah / sering tergenang',
                'Pernah banjir 1 tahun terakhir',
              ],
            },
            {
              key: 'padat_penduduk',
              type: 'yesno',
              req: true,
              label: 'Di lingkungan padat penduduk (pasar LPG 3 kg)?',
              reasons: [
                'Permukiman jarang',
                'Area sawah / kebun',
                'Kawasan industri / komersial',
                '> 1 km dari permukiman',
              ],
            },
            {
              key: 'jarak_pangkalan',
              type: 'yesno',
              req: true,
              label: 'Jarak > 100 m dari pangkalan LPG eksisting terdekat?',
              reasons: ['< 50 meter', '50–100 meter', 'Bersebelahan'],
            },
            {
              key: 'dokumen',
              type: 'checks',
              progress: true,
              label: 'Dokumen & sarana yang sudah ada (centang yang ada)',
              options: [
                'NIB dengan KBLI 47772',
                'KTP penanggung jawab outlet',
                'Rekening bank persepsi Pertamina',
                'HP/tablet, email & internet (untuk MAP)',
                'APAR sesuai ketentuan',
                'Timbangan digital',
                'Pengelola mampu mengoperasikan MAP',
              ],
            },
            {
              key: 'bank',
              type: 'radio',
              label: 'Bank persepsi',
              options: ['BRI', 'BNI', 'Mandiri', 'BSI', 'BTN', 'Bank lain'],
              show: {
                key: 'dokumen',
                has: 'Rekening bank persepsi Pertamina',
              },
            },
            {
              key: 'kesimpulan',
              type: 'radio',
              req: true,
              label: 'Kesimpulan survey',
              suggest: 'survey',
              options: ['Layak', 'Layak Bersyarat', 'Tidak Layak'],
            },
            {
              key: 'tl_auto',
              type: 'auto',
              label: 'Tindak lanjut (otomatis dari jawaban di atas)',
              src: 'tindak',
            },
          ],
        },
        {
          title: '3. Status Operasional Gerai',
          fields: [
            {
              key: 'status_gerai',
              type: 'radio',
              label: 'Status gerai KDKMP saat ini (kosongkan bila belum diketahui)',
              options: ['Operasional', 'Belum Operasional', 'Tutup Sementara', 'Tidak Ditemukan'],
            },
            {
              key: 'unit_usaha',
              type: 'checks',
              label: 'Unit usaha yang berjalan',
              show: {
                key: 'status_gerai',
                eq: 'Operasional',
              },
              options: [
                'Sembako / kelontong',
                'Apotek desa',
                'Klinik desa',
                'Simpan pinjam',
                'Cold storage / gudang',
                'Logistik / distribusi',
                'Lainnya',
              ],
            },
            {
              key: 'kendala',
              type: 'checks',
              label: 'Kendala belum operasional',
              show: {
                key: 'status_gerai',
                in: ['Belum Operasional', 'Tutup Sementara', 'Tidak Ditemukan'],
              },
              options: [
                'Bangunan belum selesai',
                'Belum ada modal / stok',
                'Pengurus belum aktif',
                'Perizinan belum lengkap',
                'Lokasi bermasalah / sengketa',
                'Lainnya',
              ],
            },
            {
              key: 'target_ops',
              type: 'radio',
              label: 'Perkiraan mulai operasional',
              show: {
                key: 'status_gerai',
                in: ['Belum Operasional', 'Tutup Sementara'],
              },
              options: ['< 1 bulan', '1–3 bulan', '> 3 bulan', 'Belum diketahui'],
            },
          ],
        },
        {
          title: '4. Agen Penyalur & Kesiapan Penyaluran LPG 3 kg',
          show: {
            key: 'status_gerai',
            nin: ['Tidak Ditemukan'],
          },
          fields: [
            {
              key: 'agen_info',
              type: 'info',
              label:
                'Agen penyalur bisa dipilih kapan saja, walaupun survey (Bagian 2) & status gerai (Bagian 3) belum selesai atau gerai belum operasional. Setelah memilih agen, tekan “Simpan agen saja” untuk langsung menyimpan. Kesiapan & status outlet LPG 3 kg bisa diisi walaupun gerai belum operasional (mis. outlet sudah menerima kiriman).',
              src: [],
              show: {
                key: 'status_gerai',
                nin: ['Operasional'],
              },
            },
            {
              key: 'agen_utama',
              type: 'agen',
              req: true,
              reqIf: {
                key: 'status_gerai',
                eq: 'Operasional',
              },
              label: 'Agen penyalur yang ditugaskan / direncanakan (nama & SoldTo)',
            },
            {
              key: 'cek_outlet',
              type: 'checks',
              progress: true,
              label: 'Kesiapan penyaluran (centang yang sudah terpenuhi)',
              options: [
                'Agen sudah konfirmasi penugasan',
                'Alokasi & jadwal kirim disepakati',
                'Outlet terdaftar di MAP & akun aktif',
                'Pelatihan MAP / Subsidi Tepat selesai',
                'Area simpan tabung layak (beratap, berventilasi, terpisah)',
                'Papan nama outlet & HET terpasang',
              ],
            },
            {
              key: 'status_outlet',
              type: 'radio',
              req: true,
              reqIf: {
                key: 'status_gerai',
                eq: 'Operasional',
              },
              label: 'Status penyaluran LPG 3 kg',
              suggest: 'outlet',
              options: ['Belum Siap', 'Siap Beroperasi', 'Sudah Operasional'],
              optLabels: {
                'Belum Siap': 'Belum Siap',
                'Siap Beroperasi': 'Siap Penyaluran',
                'Sudah Operasional': 'Sudah Penyaluran',
              },
            },
            {
              key: 'tgl_operasi',
              type: 'date',
              label: 'Tanggal mulai penyaluran',
              show: {
                key: 'status_outlet',
                eq: 'Sudah Operasional',
              },
            },
            {
              key: 'id_outlet',
              type: 'text',
              label: 'ID outlet di MAP (jika ada)',
              show: {
                key: 'status_outlet',
                in: ['Siap Beroperasi', 'Sudah Operasional'],
              },
            },
          ],
        },
        {
          title: '5. Data Pendaftaran Outlet di DDMS',
          show: {
            key: 'status_gerai',
            in: ['Operasional', 'Belum Operasional', 'Tutup Sementara'],
          },
          fields: [
            {
              key: 'ddms_status',
              type: 'radio',
              label: 'Status pendaftaran outlet di DDMS',
              options: ['Belum didaftarkan', 'Proses pendaftaran', 'Sudah terdaftar'],
            },
            {
              key: 'ddms_noreg',
              type: 'text',
              req: true,
              label: 'Nomor registrasi DDMS',
              show: {
                key: 'ddms_status',
                eq: 'Sudah terdaftar',
              },
            },
            {
              key: 'ddms_tglreg',
              type: 'date',
              label: 'Tanggal terdaftar di DDMS',
              show: {
                key: 'ddms_status',
                eq: 'Sudah terdaftar',
              },
            },
            {
              key: 'ddms_info',
              type: 'info',
              label:
                'Dipakai untuk unduhan Excel pendaftaran DDMS (Daftar Lokasi › Excel DDMS). Nama, No HP & email pengurus diambil dari data manajer KDKMP (koreksi di bagian 1); wilayah, kode pos, agen & koordinat dari data lokasi.',
              src: [],
            },
            {
              key: 'ddms_ktp',
              type: 'tel',
              label: 'No KTP manajer (16 digit) — belum ada di data manajer yang diunggah',
              pattern: '^\\d{16}$',
            },
            {
              key: 'ddms_nib',
              type: 'tel',
              label: 'Nomor NIB (13 digit)',
            },
            {
              key: 'ddms_rt',
              type: 'tel',
              label: 'RT',
            },
            {
              key: 'ddms_rw',
              type: 'tel',
              label: 'RW',
            },
            {
              key: 'ddms_kontrak',
              type: 'number',
              label: 'Jumlah tabung kontrak per bulan (kosong = qty PO terakhir)',
            },
            {
              key: 'ddms_bayar',
              type: 'radio',
              label: 'Tipe pembayaran',
              options: ['Tunai', 'Non Tunai'],
            },
            {
              key: 'ddms_bank',
              type: 'radio',
              label: 'Bank rekening outlet',
              options: ['BRI', 'BNI', 'Mandiri', 'BSI', 'BTN', 'Bank lain'],
            },
            {
              key: 'ddms_bank_lain',
              type: 'text',
              label: 'Nama bank (sesuai daftar bank DDMS)',
              show: {
                key: 'ddms_bank',
                eq: 'Bank lain',
              },
            },
            {
              key: 'ddms_rek',
              type: 'tel',
              label: 'No rekening',
            },
            {
              key: 'ddms_akun',
              type: 'text',
              label: 'Nama pemilik rekening',
            },
          ],
        },
        {
          title: '6. Dokumentasi & Catatan',
          fields: [
            {
              key: 'f_depan',
              type: 'file',
              accept: 'image',
              label: 'Foto gerai tampak depan (opsional)',
            },
            {
              key: 'f_lain',
              type: 'file',
              accept: 'any',
              label: 'Foto/dokumen pendukung (jalan, dokumen, sarana, outlet, form bertanda tangan)',
            },
            {
              key: 'catatan',
              type: 'textarea',
              label: 'Catatan (satu-satunya isian bebas)',
            },
          ],
        },
      ],
    },
  },
  FORM_ORDER: ['cek'],
  STAGES: [
    {
      id: 0,
      label: 'Belum Survey',
      color: '#9AA5B1',
    },
    {
      id: 1,
      label: 'Sudah Survey · Gerai Belum Operasional',
      color: '#3B82F6',
    },
    {
      id: 2,
      label: 'Gerai Operasional · Belum Penyaluran LPG',
      color: '#F59E0B',
    },
    {
      id: 3,
      label: 'Gerai Sudah Penyaluran LPG',
      color: '#16A34A',
    },
  ],
  TINDAK_RULES: [
    ['akses_truk', 'Tidak', 'Perbaikan akses jalan / cari lokasi alternatif'],
    ['perkerasan', 'Tidak', 'Perbaikan akses jalan / cari lokasi alternatif'],
    ['bebas_banjir', 'Tidak', 'Cari lokasi alternatif (rawan banjir)'],
    ['padat_penduduk', 'Tidak', 'Kaji ulang potensi pasar'],
    ['jarak_pangkalan', 'Tidak', 'Koordinasi jarak dengan pangkalan eksisting'],
    ['dokumen', 'NIB dengan KBLI 47772', 'Urus NIB KBLI 47772'],
    ['dokumen', 'KTP penanggung jawab outlet', 'Lengkapi KTP penanggung jawab'],
    ['dokumen', 'Rekening bank persepsi Pertamina', 'Buka rekening bank persepsi'],
    ['dokumen', 'HP/tablet, email & internet (untuk MAP)', 'Siapkan perangkat & internet'],
    ['dokumen', 'APAR sesuai ketentuan', 'Pengadaan APAR'],
    ['dokumen', 'Timbangan digital', 'Pengadaan timbangan digital'],
    ['dokumen', 'Pengelola mampu mengoperasikan MAP', 'Pelatihan aplikasi MAP'],
  ],
  OL_LBL: {
    'Belum Siap': 'Belum Siap',
    'Siap Beroperasi': 'Siap Penyaluran',
    'Sudah Operasional': 'Sudah Penyaluran',
  },
};
