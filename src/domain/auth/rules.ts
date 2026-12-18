/**
 * Aturan login — port dari Auth.gs.
 * Fungsi di file ini murni (tanpa I/O, waktu set) dapat diuji paritas.
 */

/** Konstanta AUTH (Auth.gs:10) */
export const AUTH = {
  ROLES: ['Pusat', 'Region', 'SAM', 'SBM', 'Agen', 'Manager'] as const,
  OTP_TTL: 600,
  OTP_WAIT: 60,
  OTP_PER_HOUR: 5,
  OTP_PER_DAY: 10,
  /** TTL penghitung harian = 21600 dtk (6 jam) */
  OTP_DAY_TTL: 21600,
  MAX_TRY: 5,
  SESSION_DAYS: 7,
  PIN_MAX_FAIL: 5,
  PIN_LOCK_MIN: 15,
  PIN_LOCK_MAX_MIN: 1440,
  PIN_RESET_MIN: 15,
} as const;

export type Role = (typeof AUTH.ROLES)[number];

/** Pesan error. */
export const MSG = {
  EMAIL_FORMAT: 'Format email tidak valid.',
  EMAIL_TIDAK_AKTIF: 'Email tidak terdaftar atau tidak aktif. Hubungi admin Pusat.',
  PIN_BELUM: 'PIN belum dibuat. Masuk dengan kode OTP lalu buat PIN.',
  PIN_LAMA_SALAH: 'PIN lama salah.',
  OTP_TUNGGU: 'Tunggu 1 menit sebelum meminta kode baru.',
  OTP_PER_JAM: 'Terlalu banyak permintaan kode. Coba lagi 1 jam lagi.',
  OTP_PER_HARI: 'Batas permintaan kode hari ini sudah tercapai. Coba lagi besok atau hubungi admin.',
  OTP_KEDALUWARSA: 'Kode sudah kedaluwarsa atau belum diminta. Minta kode baru.',
  OTP_TERLALU_BANYAK: 'Terlalu banyak percobaan. Minta kode baru.',
  AKUN_TIDAK_AKTIF: 'Akun tidak aktif.',
  AUTH_BELUM: 'AUTH: belum masuk',
  AUTH_TIDAK_ADA: 'AUTH: sesi tidak ditemukan',
  AUTH_BERAKHIR: 'AUTH: sesi berakhir',
  AUTH_NONAKTIF: 'AUTH: akun tidak aktif',
  MANAGER_DITOLAK: 'Halaman ini tidak tersedia untuk akun Manager KDKMP.',
  TERLALU_BANYAK_IP: 'Terlalu banyak percobaan masuk dari jaringan ini. Coba lagi beberapa menit lagi.',
} as const;

/** normEmail_ */
export const normEmail = (e: string | null | undefined) => (e ?? '').trim().toLowerCase();

/** Pola email di loginStart / requestOtp */
export const isEmailFormat = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

/** maskEmail_ */
export function maskEmail(e: string): string {
  const [a = '', b = ''] = e.split('@');
  return `${a.substring(0, 2)}•••@${b}`;
}

/** pinWeak_ (Auth.gs:31). '' = PIN boleh dipakai. */
export function pinWeak(p: string): string {
  if (!/^\d{6}$/.test(p)) return 'PIN harus 6 angka.';
  if (/^(\d)\1{5}$/.test(p)) return 'PIN tidak boleh angka yang sama semua.';
  if ('0123456789012'.includes(p) || '9876543210987'.includes(p)) return 'PIN tidak boleh angka berurutan.';
  if (/^(\d\d)\1\1$/.test(p) || /^(\d{3})\1$/.test(p)) return 'PIN terlalu mudah ditebak (pola berulang).';
  return '';
}

/** Durasi kunci PIN ke-lk (menit): 15 -> 30 -> 60 … maks 1440 (verifyPin) */
export const pinLockMinutes = (lk: number) => Math.min(AUTH.PIN_LOCK_MIN * Math.pow(2, lk - 1), AUTH.PIN_LOCK_MAX_MIN);

export const msgPinSalah = (sisa: number) =>
  `PIN salah. Sisa ${sisa} percobaan. Bila lupa atau PIN pernah diganti di alamat aplikasi lain, pilih "Lupa PIN? Masuk dengan OTP" — kode dikirim ke email.`;

export const msgPinTerkunci = (mnt: number) =>
  `PIN salah ${AUTH.PIN_MAX_FAIL} kali. PIN dikunci ${mnt >= 60 ? `${Math.round(mnt / 60)} jam` : `${mnt} menit`}; gunakan "Lupa PIN" untuk masuk dengan kode OTP.`;

export const msgPinMasihTerkunci = (hhmm: string) =>
  `PIN terkunci sampai ${hhmm} WIB karena terlalu banyak salah. Gunakan "Lupa PIN" untuk masuk dengan kode OTP.`;

export const msgOtpSalah = (sisa: number) =>
  `Kode salah. Sisa ${sisa} percobaan. Pakai kode dari email TERAKHIR (kode lama otomatis tidak berlaku).`;

/** Role Manager hanya boleh memanggil method ini (MGR_API_, Auth.gs:814) */
export const MGR_API = new Set([
  'getBootstrap',
  'me',
  'setPin',
  'cacheKey',
  'mgrHome',
  'mgrSubmit',
  'uploadFile',
  'ackPdp',
]);
