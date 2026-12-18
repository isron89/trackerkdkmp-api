import type { ColumnType, Generated } from 'kysely';

/**
 * Tipe tabel untuk Kysely.
 */
type Timestamp = ColumnType<Date, Date | string, Date | string>;

export interface UsersTable {
  email: string;
  nama: string | null;
  jabatan: string | null;
  role: 'Pusat' | 'Region' | 'SAM' | 'SBM' | 'Agen' | 'Manager';
  cakupan: string | null;
  status: 'Aktif' | 'Nonaktif';
  dibuat: Timestamp | null;
  login_terakhir: Timestamp | null;
  diubah_oleh: string | null;
  pjs_sbm: string | null;
}

/** Isi kolom data user_pin. Format lama {s,h,f,lock,lk,t}; format baru menambah a/hv. */
export interface PinData {
  /** salt per-PIN format lama */
  s?: string;
  /** hash format lama: hash_(s + '|' + email + '|' + pin) */
  h?: string;
  /** algoritma hash baru; saat ini hanya 'argon2id' */
  a?: 'argon2id';
  /** hash baru (string encoded argon2) */
  hv?: string;
  /** jumlah salah */
  f?: number;
  /** terkunci sampai (epoch ms) */
  lock?: number;
  /** berapa kali sudah terkunci*/
  lk?: number;
  /** waktu dibuat, teks WIB */
  t?: string;
}

export interface UserPinTable {
  pin_key: string;
  data: ColumnType<PinData, string, string>;
}

export interface SessionsTable {
  key: string;
  email: string;
  kedaluwarsa: ColumnType<string, number | string, number | string>;
  metode: 'otp' | 'pin';
  dibuat: Timestamp | null;
  dibuat_ms: ColumnType<string | null, number | string | null, number | string | null>;
}

export interface AuditTable {
  id: Generated<string>;
  timestamp: Timestamp;
  email: string | null;
  petugas: string | null;
  aksi: string | null;
  kdkmp_id: string | null;
  detail: string | null;
}

export interface ConfigTable {
  kunci: string;
  nilai: string | null;
  keterangan: string | null;
}

export interface AgenTable {
  soldto: string;
  nama_agen: string;
  kode_kab: string | null;
  kab_kota_kepmendagri: string | null;
  kab_kota_sumber: string | null;
}

export interface KdkmpTable {
  id: string;
  nama_koperasi: string;
}

export interface PoTable {
  po_id: string;
  agen_soldto: string | null;
  agen_nama: string | null;
}

export interface OtpCodeTable {
  email: string;
  h: string;
  n: number;
  exp: ColumnType<Date, Date, Date>;
}

export interface RateLimitTable {
  key: string;
  n: number;
  reset_at: ColumnType<Date, Date, Date>;
}

export interface EmailOutboxTable {
  id: Generated<string>;
  to_addr: string;
  subject: string;
  html: string | null;
  status: 'pending' | 'sent' | 'failed';
  attempts: Generated<number>;
  last_error: string | null;
  created_at: Generated<Date>;
  sent_at: Date | null;
  purpose: string;
}

export interface Database {
  users: UsersTable;
  user_pin: UserPinTable;
  sessions: SessionsTable;
  audit: AuditTable;
  config: ConfigTable;
  agen: AgenTable;
  kdkmp: KdkmpTable;
  po: PoTable;
  otp_code: OtpCodeTable;
  rate_limit: RateLimitTable;
  email_outbox: EmailOutboxTable;
}
