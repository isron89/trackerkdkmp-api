import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Db } from '../../lib/db.js';
import type { PinData } from '../../db/types.js';
import { AppError, AuthError, TooManyError } from '../../lib/errors.js';
import { legacyHash, pinKey, safeEqualHex, sessionKey } from '../../lib/legacyHash.js';
import { hashPin, verifyPinHash } from '../../lib/password.js';
import type { Counter } from '../../lib/rateLimit.js';
import type { Outbox } from '../../lib/mailer.js';
import { type Clock, hmWib, stampWib, ymdWib } from '../../lib/time.js';
import {
  AUTH,
  MSG,
  isEmailFormat,
  maskEmail,
  msgOtpSalah,
  msgPinMasihTerkunci,
  msgPinSalah,
  msgPinTerkunci,
  normEmail,
  pinLockMinutes,
  pinWeak,
} from '../../domain/auth/rules.js';
import { type PubUser, type UserRow, isAgen, isMgr, mgrIds, pubUser } from '../../domain/auth/user.js';
import { AuthRepo } from './auth.repo.js';

export interface Session {
  /** email */
  e: string;
  /** kedaluwarsa, epoch ms */
  x: number;
  /** metode login */
  m: 'otp' | 'pin';
  /** dibuat, epoch ms */
  t: number;
}

export interface LoginResult {
  token: string;
  expiresAt: number;
  user: PubUser;
  needPin: boolean;
  canResetPin: boolean;
}

interface Deps {
  db: Db;
  salt: string;
  counter: Counter;
  outbox: Outbox;
  clock: Clock;
  appTitle: string;
  pinLegacyDualWrite: boolean;
}

const hasPin = (p: PinData | null) => !!(p && (p.h || p.hv));

/**
 * Port Auth.gs: loginStart, verifyPin, setPin_, createSession_, requestOtp,
 * verifyOtp, logout, auth_. Perbedaan (yang sudah disetujui):
 *  1. Token tidak dikembalikan di body; route menaruhnya di cookie HttpOnly.
 *  2. PIN diverifikasi dengan argon2id. PIN format lama diterima lalu di-rehash
 *     saat berhasil login (format lama ikut disimpan selama PIN_LEGACY_DUAL_WRITE).
 *  3. LockService diganti transaksi + SELECT … FOR UPDATE; CacheService diganti tabel.
 */
export class AuthService {
  private readonly repo: AuthRepo;
  constructor(private readonly d: Deps) {
    this.repo = new AuthRepo(d.db);
  }

  private h(s: string) {
    return legacyHash(this.d.salt, s);
  }

  private async activeUser(email: string, trx?: Db): Promise<UserRow> {
    const u = await this.repo.user(email, trx);
    if (!u || u.status !== 'Aktif') throw new AppError(MSG.EMAIL_TIDAK_AKTIF);
    return u;
  }

  async appTitle(): Promise<string> {
    return (await this.repo.configValue('APP_TITLE')) || this.d.appTitle;
  }

  /** loginStart (Auth.gs:39) */
  async loginStart(rawEmail: string): Promise<{ hasPin: boolean }> {
    const email = normEmail(rawEmail);
    if (!isEmailFormat(email)) throw new AppError(MSG.EMAIL_FORMAT);
    await this.activeUser(email);
    const p = await this.repo.pinGet(pinKey(this.d.salt, email));
    return { hasPin: hasPin(p) }; // nama tidak dikirim sebelum login
  }

  /** verifyPin (Auth.gs:47) */
  async verifyPin(rawEmail: string, rawPin: string): Promise<LoginResult> {
    const email = normEmail(rawEmail);
    const pin = String(rawPin ?? '').replace(/\D/g, '');
    const u = await this.activeUser(email);
    const key = pinKey(this.d.salt, email);
    const now = this.d.clock.now();

    // Kesalahan "PIN salah" tetap harus menyimpan penghitung -> commit dulu, lempar setelahnya.
    const outcome = await this.d.db.transaction().execute(async (trx) => {
      const p = await this.repo.pinGet(key, trx, true);
      if (!p || !hasPin(p)) return { err: new AppError(MSG.PIN_BELUM) };
      if (p.lock && p.lock > now.getTime()) return { err: new AppError(msgPinMasihTerkunci(hmWib(new Date(p.lock)))) };

      const ok = p.hv
        ? await verifyPinHash(p.hv, email, pin)
        : !!p.h && safeEqualHex(this.h(`${p.s}|${email}|${pin}`), p.h);

      if (!ok) {
        p.f = (p.f ?? 0) + 1;
        if (p.f >= AUTH.PIN_MAX_FAIL) {
          p.lk = (p.lk ?? 0) + 1;
          const mnt = pinLockMinutes(p.lk);
          p.lock = now.getTime() + mnt * 60000;
          p.f = 0;
          await this.repo.pinPut(key, p, trx);
          await this.repo.audit(
            { email, petugas: u.nama, aksi: 'PIN TERKUNCI', detail: `ke-${p.lk}, ${mnt} menit` },
            trx,
          );
          return { err: new AppError(msgPinTerkunci(mnt)) };
        }
        await this.repo.pinPut(key, p, trx);
        return { err: new AppError(msgPinSalah(AUTH.PIN_MAX_FAIL - p.f)) };
      }

      p.f = 0;
      p.lock = 0;
      p.lk = 0;
      if (!p.hv) {
        // rehash transparan ke argon2id
        p.a = 'argon2id';
        p.hv = await hashPin(email, pin);
        if (!this.d.pinLegacyDualWrite) {
          delete p.h;
          delete p.s;
        }
      }
      await this.repo.pinPut(key, p, trx);
      return { err: null };
    });
    if (outcome.err) throw outcome.err;
    return this.createSession(email, u, 'pin');
  }

  /** setPin_ (Auth.gs:67) */
  async setPin(u: UserRow, ses: Session, rawPin: string, oldPin?: string): Promise<{ ok: true }> {
    const email = normEmail(u.email);
    const pin = String(rawPin ?? '');
    const w = pinWeak(pin);
    if (w) throw new AppError(w);
    const now = this.d.clock.now();
    const otpBaru = ses.m === 'otp' && now.getTime() - (ses.t || 0) < AUTH.PIN_RESET_MIN * 60000;
    const key = pinKey(this.d.salt, email);

    await this.d.db.transaction().execute(async (trx) => {
      const p = await this.repo.pinGet(key, trx, true);
      if (p && hasPin(p) && !otpBaru) {
        const old = String(oldPin ?? '');
        const ok = p.hv
          ? await verifyPinHash(p.hv, email, old)
          : !!p.h && safeEqualHex(this.h(`${p.s}|${email}|${old}`), p.h);
        if (!ok) throw new AppError(MSG.PIN_LAMA_SALAH);
      }
      const data: PinData = { a: 'argon2id', hv: await hashPin(email, pin), f: 0, lock: 0, t: stampWib(now) };
      if (this.d.pinLegacyDualWrite) {
        data.s = randomUUID();
        data.h = this.h(`${data.s}|${email}|${pin}`);
      }
      await this.repo.pinPut(key, data, trx);
      await this.repo.audit({ email, petugas: u.nama, aksi: p && hasPin(p) ? 'GANTI PIN' : 'BUAT PIN' }, trx);
    });
    return { ok: true };
  }

  /** createSession_ (Auth.gs:88). Token = 64 hex acak (setara 2 × UUID tanpa tanda hubung). */
  private async createSession(email: string, u: UserRow, how: 'otp' | 'pin'): Promise<LoginResult> {
    const token = randomBytes(32).toString('hex');
    const now = this.d.clock.now();
    const ses: Session = { e: email, x: now.getTime() + AUTH.SESSION_DAYS * 864e5, m: how, t: now.getTime() };
    await this.d.db.transaction().execute(async (trx) => {
      await this.repo.sessionInsert({ key: sessionKey(this.d.salt, token), email, x: ses.x, m: how, t: ses.t }, trx);
      await this.repo.setLoginTerakhir(email, now, trx);
      await this.repo.audit({ email, petugas: u.nama, aksi: how === 'pin' ? 'LOGIN PIN' : 'LOGIN' }, trx);
    });
    const p = await this.repo.pinGet(pinKey(this.d.salt, email));
    return { token, expiresAt: ses.x, user: await this.pub(u), needPin: !hasPin(p), canResetPin: how === 'otp' };
  }

  /** requestOtp (Auth.gs:131) */
  async requestOtp(rawEmail: string): Promise<{ ok: true; to: string }> {
    const email = normEmail(rawEmail);
    if (!isEmailFormat(email)) throw new AppError(MSG.EMAIL_FORMAT);
    const u = await this.activeUser(email);
    const c = this.d.counter;
    const now = this.d.clock.now();
    if ((await c.get(`otpw:${email}`)) > 0) throw new TooManyError(MSG.OTP_TUNGGU);
    const nH = await c.get(`otph:${email}`);
    const dk = `otpd:${email}:${ymdWib(now)}`;
    const nD = await c.get(dk);
    if (nH >= AUTH.OTP_PER_HOUR) throw new TooManyError(MSG.OTP_PER_JAM);
    if (nD >= AUTH.OTP_PER_DAY) throw new TooManyError(MSG.OTP_PER_HARI);

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.repo.otpPut(email, this.h(`${email}|${code}`), 0, new Date(now.getTime() + AUTH.OTP_TTL * 1000));
    await c.set(`otpw:${email}`, 1, AUTH.OTP_WAIT);
    await c.set(`otph:${email}`, nH + 1, 3600);
    await c.set(dk, nD + 1, AUTH.OTP_DAY_TTL);

    const title = await this.appTitle();
    const esc = (s: string | null) =>
      (s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
    const html =
      '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1F2933">' +
      `<p>Halo ${esc(u.nama)},</p><p>Kode masuk Anda untuk <b>${esc(title)}</b>:</p>` +
      `<p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#0B2545">${code}</p>` +
      '<p>Kode berlaku 10 menit dan hanya bisa dipakai sekali. Abaikan email ini bila Anda tidak meminta kode.</p></div>';
    await this.d.outbox.enqueueAndTrySend('otp', email, `Kode masuk ${title}: ${code}`, html, title);
    await this.repo.audit({ email, petugas: u.nama, aksi: 'MINTA OTP' });
    return { ok: true, to: maskEmail(email) };
  }

  /** verifyOtp (Auth.gs:162) */
  async verifyOtp(rawEmail: string, rawCode: string): Promise<LoginResult> {
    const email = normEmail(rawEmail);
    const code = String(rawCode ?? '').replace(/\D/g, '');
    const now = this.d.clock.now();

    const outcome = await this.d.db.transaction().execute(async (trx) => {
      const o = await this.repo.otpGet(email, trx, true);
      if (!o || o.exp.getTime() < now.getTime()) {
        if (o) await this.repo.otpDelete(email, trx);
        return { err: new AppError(MSG.OTP_KEDALUWARSA) };
      }
      if (o.n >= AUTH.MAX_TRY) {
        await this.repo.otpDelete(email, trx);
        return { err: new AppError(MSG.OTP_TERLALU_BANYAK) };
      }
      if (!safeEqualHex(this.h(`${email}|${code}`), o.h)) {
        const n = o.n + 1;
        await this.repo.otpPut(email, o.h, n, o.exp, trx);
        return { err: new AppError(msgOtpSalah(AUTH.MAX_TRY - n)) };
      }
      await this.repo.otpDelete(email, trx);
      const u = await this.repo.user(email, trx);
      if (!u || u.status !== 'Aktif') return { err: new AppError(MSG.AKUN_TIDAK_AKTIF) };
      // masuk via OTP membuka kunci PIN
      const key = pinKey(this.d.salt, email);
      const p = await this.repo.pinGet(key, trx, true);
      if (p && (p.lock || p.lk)) {
        p.lock = 0;
        p.f = 0;
        p.lk = 0;
        await this.repo.pinPut(key, p, trx);
      }
      return { err: null, u };
    });
    if (outcome.err) throw outcome.err;
    return this.createSession(email, outcome.u, 'otp');
  }

  /** logout (Auth.gs:179) */
  async logout(token: string | undefined): Promise<true> {
    if (token) await this.repo.sessionDelete(sessionKey(this.d.salt, token));
    return true;
  }

  /** auth_ (Auth.gs:302) */
  async authenticate(token: string | undefined): Promise<{ user: UserRow; ses: Session }> {
    if (!token) throw new AuthError(MSG.AUTH_BELUM);
    const key = sessionKey(this.d.salt, token);
    const r = await this.repo.sessionGet(key);
    if (!r) throw new AuthError(MSG.AUTH_TIDAK_ADA);
    const ses: Session = { e: r.email, x: Number(r.kedaluwarsa), m: r.metode, t: Number(r.dibuat_ms ?? 0) };
    if (ses.x < this.d.clock.now().getTime()) {
      await this.repo.sessionDelete(key);
      throw new AuthError(MSG.AUTH_BERAKHIR);
    }
    const u = await this.repo.user(ses.e);
    if (!u || u.status !== 'Aktif') {
      await this.repo.sessionDelete(key);
      throw new AuthError(MSG.AUTH_NONAKTIF);
    }
    return { user: u, ses };
  }

  async pub(u: UserRow): Promise<PubUser> {
    const agen = isAgen(u) ? await this.repo.agenNama(String(u.cakupan ?? '').trim()) : null;
    const mgrNama = isMgr(u) ? await this.repo.kdkmpNama(mgrIds(u.cakupan)) : {};
    return pubUser(u, { agen, mgrNama });
  }

  /** Job: hapus sesi kedaluwarsa (pengganti cleanSessions_ acak 20%). */
  purgeSessions(): Promise<number> {
    return this.repo.sessionPurgeExpired(this.d.clock.now().getTime());
  }
}
