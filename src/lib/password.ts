import { hash, verify } from '@node-rs/argon2';

/**
 * Hash PIN baru: argon2id (rekomendasi OWASP: m=19 MiB, t=2, p=1).
 * Email ikut di-hash agar PIN yang sama pada dua akun menghasilkan hash berbeda
 */
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const; // algoritma default @node-rs/argon2 = Argon2id

export const hashPin = (email: string, pin: string) => hash(`${email}|${pin}`, OPTS);

export async function verifyPinHash(encoded: string, email: string, pin: string): Promise<boolean> {
  try {
    return await verify(encoded, `${email}|${pin}`);
  } catch {
    return false;
  }
}
