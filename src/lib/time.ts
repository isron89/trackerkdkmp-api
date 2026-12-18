/**
 * Waktu bisnis WIB (Asia/Jakarta), apa pun zona waktu server.
 * Padanan Utilities.formatDate(..., APP.TZ, ...).
 */
export const TZ = 'Asia/Jakarta';

const parts = (d: Date) => {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return o as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>;
};

/** 'yyyyMMdd' WIB */
export function ymdWib(d: Date): string {
  const p = parts(d);
  return `${p.year}${p.month}${p.day}`;
}

/** 'HH:mm' WIB */
export function hmWib(d: Date): string {
  const p = parts(d);
  return `${p.hour}:${p.minute}`;
}

/** 'yyyy-MM-dd HH:mm:ss' WIB (format now_() lama) */
export function stampWib(d: Date): string {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Jam dapat diset agar domain & tes deterministik. */
export interface Clock {
  now(): Date;
}
export const systemClock: Clock = { now: () => new Date() };
