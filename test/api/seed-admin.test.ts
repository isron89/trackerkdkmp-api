import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'kysely';
import { SALT, freshDb, makeApp } from './helpers.js';
import { seedAdmin } from '../../src/db/seed-admin.js';

let ctx: ReturnType<typeof makeApp>;
const base = { DATABASE_URL: 'x', AUTH_SALT: SALT, SEED_ADMIN_EMAIL: ' Admin@Contoh.co.id ' };

beforeAll(async () => {
  await freshDb();
  ctx = makeApp();
  await sql`TRUNCATE users, user_pin, audit`.execute(ctx.db);
});
afterAll(async () => {
  await ctx.db.destroy();
});

describe('seeder admin', () => {
  it('membuat 1 user Pusat (padanan ensureOwnerUser_) dan idempotent', async () => {
    const r1 = await seedAdmin(ctx.db, { ...base, SEED_ADMIN_PIN: '385194' });
    expect(r1).toEqual({ email: 'admin@contoh.co.id', dibuat: true, pin: 'dipasang' });
    const u = await ctx.db
      .selectFrom('users')
      .selectAll()
      .where('email', '=', 'admin@contoh.co.id')
      .executeTakeFirstOrThrow();
    expect(u).toMatchObject({
      nama: 'Pemilik aplikasi',
      jabatan: 'Admin Tracker',
      role: 'Pusat',
      cakupan: 'Semua',
      status: 'Aktif',
    });

    const r2 = await seedAdmin(ctx.db, { ...base, SEED_ADMIN_NAMA: 'Lain', SEED_ADMIN_PIN: '385194' });
    expect(r2).toEqual({ email: 'admin@contoh.co.id', dibuat: false, pin: 'sudah-ada' });
    expect((await ctx.db.selectFrom('users').select('nama').executeTakeFirstOrThrow()).nama).toBe('Pemilik aplikasi');
    expect((await ctx.db.selectFrom('audit').select('aksi').execute()).map((a) => a.aksi)).toEqual(['TAMBAH USER']);
  });

  it('admin hasil seeder bisa login dengan PIN dan kelola = true', async () => {
    const a = request.agent(ctx.app);
    const c = await a.get('/api/v1/auth/csrf');
    const r = await a
      .post('/api/v1/auth/pin')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', c.body.csrfToken as string)
      .send({ email: 'admin@contoh.co.id', pin: '385194' });
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ role: 'Pusat', cakupan: 'Semua', kelola: true });
  });

  it('menolak PIN di produksi dan PIN lemah', async () => {
    await expect(seedAdmin(ctx.db, { ...base, NODE_ENV: 'production', SEED_ADMIN_PIN: '385194' })).rejects.toThrow(
      /produksi/,
    );
    await expect(
      seedAdmin(ctx.db, { ...base, SEED_ADMIN_EMAIL: 'baru@contoh.co.id', SEED_ADMIN_PIN: '123456' }),
    ).rejects.toThrow('PIN tidak boleh angka berurutan.');
    expect(
      await ctx.db.selectFrom('users').select('email').where('email', '=', 'baru@contoh.co.id').executeTakeFirst(),
    ).toBeUndefined();
  });
});
