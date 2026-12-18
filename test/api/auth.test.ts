import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'kysely';
import { SALT, freshDb, makeApp } from './helpers.js';
import { legacyHash, pinKey, sessionKey } from '../../src/lib/legacyHash.js';

const ORIGIN = 'http://localhost:5173';
let ctx: ReturnType<typeof makeApp>;

beforeAll(async () => {
  await freshDb();
  ctx = makeApp();
});
afterAll(async () => {
  await ctx.db.destroy();
});
beforeEach(async () => {
  await sql`TRUNCATE users, user_pin, sessions, otp_code, rate_limit, email_outbox, audit`.execute(ctx.db);
  await ctx.db
    .insertInto('users')
    .values([
      {
        email: 'sbm@contoh.co.id',
        nama: 'Budi',
        jabatan: 'SBM',
        role: 'SBM',
        cakupan: 'SBM A',
        status: 'Aktif',
        pjs_sbm: 'SBM B',
        dibuat: null,
        login_terakhir: null,
        diubah_oleh: null,
      },
      {
        email: 'off@contoh.co.id',
        nama: 'Off',
        jabatan: null,
        role: 'SAM',
        cakupan: 'SAM 1',
        status: 'Nonaktif',
        pjs_sbm: null,
        dibuat: null,
        login_terakhir: null,
        diubah_oleh: null,
      },
    ])
    .execute();
  ctx.sent.length = 0;
});

/** agen supertest dengan cookie + token CSRF (ikut berganti setelah login, seperti di browser) */
async function client() {
  const a = request.agent(ctx.app);
  let csrf = '';
  const track = (r: request.Response) => {
    const m = ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .map((x) => /^kdkmp_csrf=([^;]+)/.exec(x)?.[1])
      .find(Boolean);
    if (m) csrf = m;
    return r;
  };
  track(await a.get('/api/v1/auth/csrf'));
  const post = async (url: string, body?: object) =>
    track(
      await a
        .post(url)
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', csrf)
        .send(body ?? {}),
    );
  const put = async (url: string, body?: object) =>
    track(
      await a
        .put(url)
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', csrf)
        .send(body ?? {}),
    );
  return { a, post, put };
}

async function loginOtp(c: Awaited<ReturnType<typeof client>>, email = 'sbm@contoh.co.id') {
  expect((await c.post('/api/v1/auth/otp', { email })).status).toBe(200);
  const code = /: (\d{6})$/.exec(ctx.sent.at(-1)!.subject)![1]!;
  return c.post('/api/v1/auth/otp/verify', { email, code });
}

describe('CSRF', () => {
  it('menolak POST tanpa token', async () => {
    const r = await request(ctx.app).post('/api/v1/auth/start').send({ email: 'sbm@contoh.co.id' });
    expect(r.status).toBe(403);
  });
  it('menolak origin asing', async () => {
    const c = await client();
    const r = await c.a.post('/api/v1/auth/start').set('Origin', 'https://jahat.example').send({ email: 'x' });
    expect(r.status).toBe(403);
  });
});

describe('loginStart', () => {
  it('format & status email memakai pesan lama', async () => {
    const c = await client();
    expect((await c.post('/api/v1/auth/start', { email: 'bukan-email' })).body.error.message).toBe(
      'Format email tidak valid.',
    );
    expect((await c.post('/api/v1/auth/start', { email: 'off@contoh.co.id' })).body.error.message).toBe(
      'Email tidak terdaftar atau tidak aktif. Hubungi admin Pusat.',
    );
    expect((await c.post('/api/v1/auth/start', { email: ' SBM@contoh.co.id ' })).body).toEqual({ hasPin: false });
  });
});

describe('OTP', () => {
  it('kirim, jeda 60 dtk, salah, benar → cookie HttpOnly', async () => {
    const c = await client();
    const r1 = await c.post('/api/v1/auth/otp', { email: 'sbm@contoh.co.id' });
    expect(r1.body).toEqual({ ok: true, to: 'sb•••@contoh.co.id' });
    expect(ctx.sent[0]!.subject).toMatch(/^Kode masuk Tracker Pengecekan Lokasi KDKMP: \d{6}$/);
    expect(ctx.sent[0]!.html).toContain('Halo Budi');
    // isi email tidak tersimpan setelah terkirim
    const ob = await ctx.db.selectFrom('email_outbox').selectAll().executeTakeFirstOrThrow();
    expect(ob.status).toBe('sent');
    expect(ob.html).toBeNull();

    const r2 = await c.post('/api/v1/auth/otp', { email: 'sbm@contoh.co.id' });
    expect(r2.status).toBe(429);
    expect(r2.body.error.message).toBe('Tunggu 1 menit sebelum meminta kode baru.');

    const bad = await c.post('/api/v1/auth/otp/verify', { email: 'sbm@contoh.co.id', code: '000000x' });
    // peluang 1:1.000.000 kode acak = 000000
    if (bad.status === 400) expect(bad.body.error.message).toMatch(/^Kode salah\. Sisa 4 percobaan\./);

    const code = /: (\d{6})$/.exec(ctx.sent[0]!.subject)![1]!;
    const ok = await c.post('/api/v1/auth/otp/verify', { email: 'sbm@contoh.co.id', code });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      needPin: true,
      canResetPin: true,
      user: { email: 'sbm@contoh.co.id', cakupanLabel: 'SBM A + Pjs SBM B' },
    });
    expect(ok.body.token).toBeUndefined();
    const sid = ([] as string[]).concat(ok.headers['set-cookie'] ?? []).find((x) => x.startsWith('kdkmp_sid='))!;
    expect(sid).toMatch(/HttpOnly/);
    expect(sid).toMatch(/SameSite=Strict/);

    const me = await c.a.get('/api/v1/me');
    expect(me.status).toBe(200);
    expect(me.body.session.metode).toBe('otp');
    const audit = await ctx.db.selectFrom('audit').select('aksi').execute();
    expect(audit.map((x) => x.aksi)).toEqual(expect.arrayContaining(['MINTA OTP', 'LOGIN']));
  });

  it('kode dipakai sekali', async () => {
    const c = await client();
    await c.post('/api/v1/auth/otp', { email: 'sbm@contoh.co.id' });
    const code = /: (\d{6})$/.exec(ctx.sent[0]!.subject)![1]!;
    expect((await c.post('/api/v1/auth/otp/verify', { email: 'sbm@contoh.co.id', code })).status).toBe(200);
    const again = await c.post('/api/v1/auth/otp/verify', { email: 'sbm@contoh.co.id', code });
    expect(again.body.error.message).toBe('Kode sudah kedaluwarsa atau belum diminta. Minta kode baru.');
  });
});

describe('PIN', () => {
  it('buat PIN setelah OTP, lalu masuk dengan PIN (argon2id + format lama selama dual write)', async () => {
    const c = await client();
    await loginOtp(c);
    expect((await c.put('/api/v1/me/pin', { pin: '123456' })).body.error.message).toBe(
      'PIN tidak boleh angka berurutan.',
    );
    expect((await c.put('/api/v1/me/pin', { pin: '385194' })).status).toBe(200);
    const row = await ctx.db
      .selectFrom('user_pin')
      .select('data')
      .where('pin_key', '=', pinKey(SALT, 'sbm@contoh.co.id'))
      .executeTakeFirstOrThrow();
    expect(row.data.a).toBe('argon2id');
    expect(row.data.hv).toMatch(/^\$argon2id\$/);
    expect(row.data.h).toBe(legacyHash(SALT, `${row.data.s}|sbm@contoh.co.id|385194`));

    const c2 = await client();
    expect((await c2.post('/api/v1/auth/start', { email: 'sbm@contoh.co.id' })).body).toEqual({ hasPin: true });
    const r = await c2.post('/api/v1/auth/pin', { email: 'sbm@contoh.co.id', pin: '385194' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ needPin: false, canResetPin: false });
  });

  it('PIN format lama diterima lalu di-rehash', async () => {
    const s = 'b1c2d3e4-0000-4000-8000-000000000001';
    const legacy = { s, h: legacyHash(SALT, `${s}|sbm@contoh.co.id|385194`), f: 0, lock: 0, t: '2026-11-01 08:00:00' };
    await ctx.db
      .insertInto('user_pin')
      .values({ pin_key: pinKey(SALT, 'sbm@contoh.co.id'), data: JSON.stringify(legacy) })
      .execute();
    const c = await client();
    expect((await c.post('/api/v1/auth/pin', { email: 'sbm@contoh.co.id', pin: '385194' })).status).toBe(200);
    const row = await ctx.db.selectFrom('user_pin').select('data').executeTakeFirstOrThrow();
    expect(row.data.hv).toMatch(/^\$argon2id\$/);
    expect(row.data.h).toBe(legacy.h); // tetap ada selama PIN_LEGACY_DUAL_WRITE=true (jendela rollback)
  });

  it('5 kali salah → terkunci 15 menit, pesan sama dengan versi lama', async () => {
    const s = 'b1c2d3e4-0000-4000-8000-000000000002';
    await ctx.db
      .insertInto('user_pin')
      .values({
        pin_key: pinKey(SALT, 'sbm@contoh.co.id'),
        data: JSON.stringify({ s, h: legacyHash(SALT, `${s}|sbm@contoh.co.id|385194`) }),
      })
      .execute();
    const c = await client();
    for (let i = 4; i >= 1; i--) {
      const r = await c.post('/api/v1/auth/pin', { email: 'sbm@contoh.co.id', pin: '000001' });
      expect(r.body.error.message).toMatch(new RegExp(`^PIN salah\\. Sisa ${i} percobaan\\.`));
    }
    const r5 = await c.post('/api/v1/auth/pin', { email: 'sbm@contoh.co.id', pin: '000001' });
    expect(r5.body.error.message).toBe(
      'PIN salah 5 kali. PIN dikunci 15 menit; gunakan "Lupa PIN" untuk masuk dengan kode OTP.',
    );
    const r6 = await c.post('/api/v1/auth/pin', { email: 'sbm@contoh.co.id', pin: '385194' });
    expect(r6.body.error.message).toMatch(/^PIN terkunci sampai \d\d:\d\d WIB/);
    // masuk via OTP membuka kunci
    await loginOtp(c);
    const after = await client();
    expect((await after.post('/api/v1/auth/pin', { email: 'sbm@contoh.co.id', pin: '385194' })).status).toBe(200);
  });
});

describe('sesi', () => {
  it('logout menghapus sesi', async () => {
    const c = await client();
    await loginOtp(c);
    expect((await c.post('/api/v1/auth/logout')).status).toBe(200);
    const me = await c.a.get('/api/v1/me');
    expect(me.status).toBe(401);
    expect(me.body.error.message).toBe('AUTH: belum masuk');
  });

  it('sesi lama (token localStorage) bisa dipindah ke cookie', async () => {
    const token = 'a'.repeat(64);
    await ctx.db
      .insertInto('sessions')
      .values({
        key: sessionKey(SALT, token),
        email: 'sbm@contoh.co.id',
        kedaluwarsa: Date.now() + 864e5,
        metode: 'pin',
        dibuat: new Date(),
        dibuat_ms: Date.now(),
      })
      .execute();
    const c = await client();
    const r = await c.post('/api/v1/auth/session/adopt', { token });
    expect(r.status).toBe(200);
    expect((await c.a.get('/api/v1/me')).body.user.email).toBe('sbm@contoh.co.id');
  });

  it('akun dinonaktifkan → sesi ditolak', async () => {
    const c = await client();
    await loginOtp(c);
    await ctx.db.updateTable('users').set({ status: 'Nonaktif' }).where('email', '=', 'sbm@contoh.co.id').execute();
    const me = await c.a.get('/api/v1/me');
    expect(me.status).toBe(401);
    expect(me.body.error.message).toBe('AUTH: akun tidak aktif');
  });
});

describe('health', () => {
  it('readyz', async () => {
    await request(ctx.app).get('/healthz/readyz').expect(200);
  });
});
