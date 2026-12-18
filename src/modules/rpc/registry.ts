/**
 * Daftar method (switch api0_ di Auth.gs:216) -> handler port.
 * Satu tempat untuk: nama method, pemeriksa hak akses, dan fungsi bisnisnya
 *   auth_ -> cellSafe_ (lihat catatan) -> batas Manager (MGR_API_) -> pemeriksa per method -> fungsi.
 */
import type { Ctx } from '../core/ctx.js';
import { fail } from '../core/ctx.js';
import { checkFileScope, checkScope, denyAgen, requireAdmin, requirePusat } from '../core/scope.js';

export type Args = unknown[];
export type Handler = (c: Ctx, a: Args) => unknown;

export type Guard = 'pusat' | 'admin' | 'noAgen' | 'scope0' | 'scope1' | 'file0';

export interface MethodDef {
  /** pemeriksa sebelum fungsi, urutan sama dengan api0_ */
  guards?: Guard[];
  /** method yang menulis data dijalankan di dalam transaksi + kunci global (LockService lama) */
  write?: boolean;
  fn: Handler;
}

const REG = new Map<string, MethodDef>();

export function register(defs: Record<string, MethodDef | Handler>) {
  for (const [k, v] of Object.entries(defs)) {
    if (REG.has(k)) throw new Error('method ganda: ' + k);
    REG.set(k, typeof v === 'function' ? { fn: v } : v);
  }
}
export const methods = () => [...REG.keys()].sort();
export const getMethod = (name: string) => REG.get(name);

export async function runGuards(c: Ctx, g: Guard[] | undefined, a: Args) {
  for (const x of g ?? []) {
    if (x === 'pusat') requirePusat(c.u);
    else if (x === 'admin') requireAdmin(c.u);
    else if (x === 'noAgen') denyAgen(c.u);
    else if (x === 'scope0') await checkScope(c, c.u, a[0]);
    else if (x === 'scope1') await checkScope(c, c.u, a[1]);
    else if (x === 'file0') await checkFileScope(c, c.u, a[0]);
  }
}

export function unknownMethod(method: string): never {
  fail(
    'Perintah tidak dikenal: ' +
      method +
      '. File server belum diperbarui (Auth.gs/Trx.gs) atau deployment belum versi baru.',
  );
}
