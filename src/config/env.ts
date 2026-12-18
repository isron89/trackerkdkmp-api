import { z } from 'zod';

/**
 * Konfigurasi dari environment. Divalidasi sekali saat start: env yang salah membuat proses gagal start.
 */
const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  /** Origin publik aplikasi (web + api di domain yang sama), mis. https://tracker.example.co.id */
  APP_ORIGIN: z.url(),
  /** Judul default jika Config APP_TITLE kosong (APP.TITLE di Code.gs) */
  APP_TITLE: z.string().default('Tracker Pengecekan Lokasi KDKMP'),

  DATABASE_URL: z.string().min(1),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),

  /** Salt global hash_ lama (Script Property AUTH_SALT). Disimpan di Secret Manager, bukan di DB. */
  AUTH_SALT: z.string().min(8),
  /** Selama jendela rollback, PIN baru juga ditulis dalam format lama agar aplikasi lama tetap bisa dipakai. */
  PIN_LEGACY_DUAL_WRITE: bool.default(true),

  /** Cookie sesi. Di prod wajib Secure; nama berawalan __Host- mengunci cookie ke host ini. */
  COOKIE_SECURE: bool.default(true),
  SESSION_COOKIE: z.string().default('__Host-kdkmp_sid'),
  CSRF_COOKIE: z.string().default('__Host-kdkmp_csrf'),
  TRUST_PROXY: z.string().default('1'),

  /** Batas percobaan login per IP (server.js lama: 600 / 15 menit) */
  LOGIN_IP_MAX: z.coerce.number().int().positive().default(600),
  LOGIN_IP_WINDOW_SEC: z.coerce.number().int().positive().default(900),

  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  /** true untuk port 465 (TLS langsung); false untuk 587 (STARTTLS) atau server lokal */
  SMTP_SECURE: bool.default(false),
  MAIL_FROM: z.string().default('Tracker KDKMP <no-reply@localhost>'),

  /** Kunci signature tautan lampiran /f/:id?s= (FILE_KEY lama). Harus SAMA dengan aplikasi lama agar tautan lama tetap berlaku. */
  FILE_KEY: z.string().default(''),
  /** Penyimpanan isi lampiran: bucket Cloud Storage (objek <GCS_PREFIX><id>) atau folder lokal (pengembangan) */
  GCS_BUCKET: z.string().default(''),
  GCS_PREFIX: z.string().default('files/'),
  STORAGE_DIR: z.string().default(''),
  /** Batas unggah per file (UPLOAD_MAX_MB_ lama) */
  UPLOAD_MAX_MB: z.coerce.number().positive().default(20),
  /** Kunci versi index lokasi (IDX_KEY_SECRET lama, untuk cacheKey) */
  IDX_KEY_SECRET: z.string().default(''),

  /** Job (Cloud Scheduler): audience OIDC = URL endpoint job; email SA pemanggil yang diizinkan */
  JOB_OIDC_AUDIENCE: z.string().default(''),
  JOB_INVOKER_SA: z.string().default(''),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Konfigurasi environment tidak valid: ${detail}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production') {
    if (!env.COOKIE_SECURE) throw new Error('COOKIE_SECURE wajib true di produksi');
    if (!env.JOB_OIDC_AUDIENCE || !env.JOB_INVOKER_SA)
      throw new Error('JOB_OIDC_AUDIENCE dan JOB_INVOKER_SA wajib diisi di produksi');
    if (env.FILE_KEY.length < 16) throw new Error('FILE_KEY wajib diisi di produksi (sama dengan aplikasi lama)');
    if (!env.GCS_BUCKET) throw new Error('GCS_BUCKET wajib diisi di produksi');
    if (!env.IDX_KEY_SECRET) throw new Error('IDX_KEY_SECRET wajib diisi di produksi');
  }
  return env;
}
