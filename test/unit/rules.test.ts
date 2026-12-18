import { describe, expect, it } from 'vitest';
import { maskEmail, msgPinTerkunci, normEmail, pinLockMinutes, pinWeak } from '../../src/domain/auth/rules.js';
import { pjsList, pubUser, type UserRow } from '../../src/domain/auth/user.js';

describe('pinWeak (Auth.gs:31)', () => {
  it.each([
    ['12345', 'PIN harus 6 angka.'],
    ['12a456', 'PIN harus 6 angka.'],
    ['111111', 'PIN tidak boleh angka yang sama semua.'],
    ['123456', 'PIN tidak boleh angka berurutan.'],
    ['789012', 'PIN tidak boleh angka berurutan.'],
    ['890123', ''], // perilaku lama: urutan melingkar hanya sampai ...9012,
    ['543210', 'PIN tidak boleh angka berurutan.'],
    ['121212', 'PIN terlalu mudah ditebak (pola berulang).'],
    ['385385', 'PIN terlalu mudah ditebak (pola berulang).'],
    ['385194', ''],
  ])('%s → %s', (pin, msg) => expect(pinWeak(pin)).toBe(msg));
});

describe('kunci PIN berlipat', () => {
  it('15 → 30 → 60 … maks 1440 menit', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(pinLockMinutes)).toEqual([15, 30, 60, 120, 240, 480, 960, 1440]);
  });
  it('pesan jam vs menit', () => {
    expect(msgPinTerkunci(15)).toContain('PIN dikunci 15 menit');
    expect(msgPinTerkunci(120)).toContain('PIN dikunci 2 jam');
  });
});

describe('util', () => {
  it('normEmail & maskEmail', () => {
    expect(normEmail('  Budi@Contoh.CO.id ')).toBe('budi@contoh.co.id');
    expect(maskEmail('budi@contoh.co.id')).toBe('bu•••@contoh.co.id');
  });
});

const base: UserRow = {
  email: 'a@b.co',
  nama: 'A',
  jabatan: 'J',
  role: 'SBM',
  cakupan: 'SBM 1',
  status: 'Aktif',
  pjs_sbm: null,
};

describe('pubUser_ (Auth.gs:482)', () => {
  it('SBM dengan Pjs', () => {
    const u = { ...base, pjs_sbm: 'SBM 2; SBM 1\nSBM 3' };
    expect(pjsList(u)).toEqual(['SBM 2', 'SBM 3']);
    expect(pubUser(u)).toMatchObject({
      pjs: ['SBM 2', 'SBM 3'],
      cakupanLabel: 'SBM 1 + Pjs SBM 2, SBM 3',
      kelola: false,
    });
  });
  it('Agen', () => {
    expect(pubUser({ ...base, role: 'Agen', cakupan: '123' }, { agen: { nama: 'PT X' } })).toMatchObject({
      agen: 'PT X',
      cakupanLabel: 'PT X (SoldTo 123)',
    });
    expect(pubUser({ ...base, role: 'Agen', cakupan: '9' })).toMatchObject({
      agen: '',
      cakupanLabel: 'Agen (SoldTo 9)',
    });
  });
  it('Manager', () => {
    const u = { ...base, role: 'Manager' as const, cakupan: 'kdk00001, KDK00002' };
    expect(pubUser(u, { mgrNama: { KDK00001: 'Kop A' } })).toMatchObject({
      cakupanLabel: 'Kop A (KDK00001), KDK00002',
      kelola: false,
    });
  });
  it('Region = kelola', () => {
    expect(pubUser({ ...base, role: 'Region' }).kelola).toBe(true);
  });
});
