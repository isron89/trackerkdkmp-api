import { describe, expect, it } from 'vitest';
import { legacyHash, pinKey, sessionKey } from '../../src/lib/legacyHash.js';

/*
 * Vektor uji hash_ (Auth.gs:732). Sebelum cutover, TAMBAHKAN vektor dari produksi:
 * pinKey akun uji di gas_prop dan kunci S_ sesi uji, dengan AUTH_SALT produksi
 * (jalankan lokal, jangan commit salt-nya).
 */
const SALT = '3f6c1a2e-9b7d-4c1e-8f20-5a6b7c8d9e01';

describe('legacyHash (paritas hash_)', () => {
  it('sha256(salt|s) hex', () => {
    expect(legacyHash(SALT, 'abc')).toBe('3b769067a29953e64388a0578314891aa04442cae821cb8835cdb5fd117e582e');
  });
  it('pinKey = PIN_ + 40 hex pertama hash_(pin|email)', () => {
    expect(pinKey(SALT, 'budi@contoh.co.id')).toBe('PIN_b6ddacdcc2cf56018421b7b8ecf77ce56d9c2d8c');
  });
  it('sessionKey = S_ + hash_(token)', () => {
    expect(sessionKey(SALT, 'tok')).toBe('S_85bbe068a75d9862ee7efe1528f91447b3e1b169e570128dd98bdd01c6d21972');
  });
});
