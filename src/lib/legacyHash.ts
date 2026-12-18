import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Port PERSIS hash_ di Auth.gs:732:
 *   computeDigest(SHA_256, salt + '|' + s, UTF_8) -> hex huruf kecil.
 * Dipakai untuk kunci sesi (S_), kunci PIN (PIN_), OTP, dan verifikasi PIN lama.
 */
export function legacyHash(salt: string, s: string): string {
  return createHash('sha256').update(`${salt}|${s}`, 'utf8').digest('hex');
}

/** Kunci sesi lama: 'S_' + hash_(token) */
export const sessionKey = (salt: string, token: string) => `S_${legacyHash(salt, token)}`;

/** Kunci PIN lama: 'PIN_' + hash_('pin|' + email).substring(0, 40) */
export const pinKey = (salt: string, email: string) => `PIN_${legacyHash(salt, `pin|${email}`).substring(0, 40)}`;

/** Perbandingan hex dengan waktu tetap. */
export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
