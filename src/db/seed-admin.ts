import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createDb, type Db } from '../lib/db.js';
import { legacyHash, pinKey } from '../lib/legacyHash.js';
import { hashPin } from '../lib/password.js';
import { stampWib } from '../lib/time.js';
import { isEmailFormat, normEmail, pinWeak } from '../domain/auth/rules.js';
import type { PinData } from './types.js';

/**
 * Seeder 1 user admin KDKMP (role Pusat). Padanan ensureOwnerUser_ (Auth.gs:688):
 * Nama 'Pemilik aplikasi', Jabatan 'Admin Tracker', Role 'Pusat', Cakupan 'Semua', Status 'Aktif'.
 *
 * Idempotent: jika email sudah terdaftar, data pengguna TIDAK diubah.
 * Admin masuk dengan OTP lalu membuat PIN. Khusus lokal/staging, PIN awal boleh diisi
 * lewat SEED_ADMIN_PIN (ditolak di prod, dan hanya dipasang jika akun belum punya PIN).
 *
 *   SEED_ADMIN_EMAIL=admin@contoh.co.id npm run seed:admin
 */
const SeedEnv = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  AUTH_SALT: z.string().min(8),
  PIN_LEGACY_DUAL_WRITE: z.enum(['true', 'false', '1', '0']).default('true'),
  SEED_ADMIN_EMAIL: z.string().min(1, 'SEED_ADMIN_EMAIL wajib diisi'),
  SEED_ADMIN_NAMA: z.string().default('Pemilik aplikasi'),
  SEED_ADMIN_JABATAN: z.string().default('Admin Tracker'),
  SEED_ADMIN_PIN: z.string().optional(),
});

export interface SeedResult {
  email: string;
  dibuat: boolean;
  pin: 'dipasang' | 'sudah-ada' | 'tidak-diisi';
}

export async function seedAdmin(db: Db, source: NodeJS.ProcessEnv = process.env): Promise<SeedResult> {
  const env = SeedEnv.parse(source);
  const email = normEmail(env.SEED_ADMIN_EMAIL);
  if (!isEmailFormat(email)) throw new Error('Format email tidak valid.');
  if (env.SEED_ADMIN_PIN && env.NODE_ENV === 'production')
    throw new Error(
      'SEED_ADMIN_PIN tidak boleh dipakai di produksi. Admin membuat PIN sendiri setelah masuk dengan OTP.',
    );
  if (env.SEED_ADMIN_PIN) {
    const w = pinWeak(env.SEED_ADMIN_PIN);
    if (w) throw new Error(w);
  }
  const dual = env.PIN_LEGACY_DUAL_WRITE === 'true' || env.PIN_LEGACY_DUAL_WRITE === '1';
  const now = new Date();

  return db.transaction().execute(async (trx) => {
    const ins = await trx
      .insertInto('users')
      .values({
        email,
        nama: env.SEED_ADMIN_NAMA,
        jabatan: env.SEED_ADMIN_JABATAN,
        role: 'Pusat',
        cakupan: 'Semua',
        status: 'Aktif',
        dibuat: now,
        login_terakhir: null,
        diubah_oleh: 'seeder',
        pjs_sbm: null,
      })
      .onConflict((oc) => oc.column('email').doNothing())
      .returning('email')
      .executeTakeFirst();
    const dibuat = !!ins;
    if (dibuat) {
      await trx
        .insertInto('audit')
        .values({
          timestamp: now,
          email: 'seeder',
          petugas: 'seeder',
          aksi: 'TAMBAH USER',
          kdkmp_id: '',
          detail: `${email} • Pusat • Semua • Aktif`,
        })
        .execute();
    }

    let pin: SeedResult['pin'] = 'tidak-diisi';
    if (env.SEED_ADMIN_PIN) {
      const key = pinKey(env.AUTH_SALT, email);
      const ada = await trx.selectFrom('user_pin').select('pin_key').where('pin_key', '=', key).executeTakeFirst();
      if (ada) pin = 'sudah-ada';
      else {
        const data: PinData = {
          a: 'argon2id',
          hv: await hashPin(email, env.SEED_ADMIN_PIN),
          f: 0,
          lock: 0,
          t: stampWib(now),
        };
        if (dual) {
          data.s = randomUUID();
          data.h = legacyHash(env.AUTH_SALT, `${data.s}|${email}|${env.SEED_ADMIN_PIN}`);
        }
        await trx
          .insertInto('user_pin')
          .values({ pin_key: key, data: JSON.stringify(data) })
          .execute();
        pin = 'dipasang';
      }
    }
    return { email, dibuat, pin };
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL belum diisi');
    process.exit(1);
  }
  const { db } = createDb(url, 1);
  seedAdmin(db)
    .then((r) => {
      console.log(
        r.dibuat ? `admin dibuat: ${r.email} (Pusat, Semua, Aktif)` : `admin sudah ada, tidak diubah: ${r.email}`,
        `| PIN: ${r.pin}`,
      );
    })
    .catch((e: unknown) => {
      console.error((e as Error).message);
      process.exitCode = 1;
    })
    .finally(() => void db.destroy());
}
