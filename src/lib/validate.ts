import type { z } from 'zod';
import { AppError } from './errors.js';

/** Validasi input. Pesan pertama ditampilkan ke pengguna; seluruh isu ada di details. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new AppError(first?.message ?? 'Input tidak valid.', 400, 'VALIDATION', r.error.issues);
  }
  return r.data;
}
