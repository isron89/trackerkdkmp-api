/**
 * Utilitas kecil padanan fungsi umum di Code.gs / Auth.gs.
 */
import { createHash } from 'node:crypto';
import { stampWib, TZ } from '../lib/time.js';
import { str } from './codec.js';

export { str };

/** normEmail_ (Auth.gs:728) */
export const normEmail = (e: unknown) => str(e).trim().toLowerCase();

/** kabCode_ (Code.gs:1499) */
export function kabCode(x: unknown): string {
  if (typeof x === 'number') return x.toFixed(2);
  const s = str(x).trim();
  return /^\d+\.\d$/.test(s) ? s + '0' : s;
}

/** tgl10_ (Code.gs:350): nilai sel -> 'yyyy-MM-dd' ('' jika bukan tanggal) */
export function tgl10(x: unknown): string {
  if (x instanceof Date) return isNaN(x.getTime()) ? '' : stampWib(x).substring(0, 10);
  const t = str(x).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}

/** Utilities.formatDate(d, TZ, pola) */
export function fmtDate(d: Date, pattern: string): string {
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
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(d)) p[x.type] = x.value;
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    Number(p.month) - 1
  ]!;
  return pattern
    .replace(/MMM/g, '\uE000')
    .replace(/yyyy/g, p.year!)
    .replace(/yy/g, p.year!.slice(2))
    .replace(/MM/g, p.month!)
    .replace(/dd/g, p.day!)
    .replace(/HH/g, p.hour!)
    .replace(/mm/g, p.minute!)
    .replace(/ss/g, p.second!)
    .replace(/\uE000/g, mon);
}

/** MD5 hex (Utilities.computeDigest MD5 -> hex) */
export const md5hex = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');

/** esc_ (Auth.gs:730) */
export const esc = (s: unknown) =>
  str(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Number(x) || 0 */
export const num0 = (x: unknown) => Number(x) || 0;

/** hariSejak_ (Code.gs:2422): selisih hari kalender antara dua 'yyyy-MM-dd' */
export function hariSejak(tgl: string, hariIni: string): number | null {
  if (!tgl) return null;
  const a = Date.UTC(+tgl.substring(0, 4), +tgl.substring(5, 7) - 1, +tgl.substring(8, 10));
  const b = Date.UTC(+hariIni.substring(0, 4), +hariIni.substring(5, 7) - 1, +hariIni.substring(8, 10));
  return Math.round((b - a) / 864e5);
}
