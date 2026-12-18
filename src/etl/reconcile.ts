/**
 * Rekonsiliasi sesudah ETL (06 §6):
 *  1. jumlah baris per sheet = per tabel (+ yang ditolak / kosong)
 *  2. jumlah & distribusi kolom penting (Qty/Nilai PO, status, tahap, batal, enum KDKMP)
 *  3. ETL BALIK per sel: setiap baris tabel dibentuk ulang ke bentuk sheet lalu
 *     dibandingkan dengan sel sumber (setelah normalisasi E-02/E-03). Target 0 selisih.
 */
import type pg from 'pg';
import { expectLegacy, fromDb, str } from '../legacy/codec.js';
import { KDKMP, SHEETS, TRANSAKSI, type SheetDef } from '../legacy/sheets.js';
import type { GasSource } from './source.js';
import { resolveBooks } from './source.js';
import { plain, readHeader } from './transform.js';

export interface Diff {
  sheet: string;
  idx: number;
  kolom: string;
  sumber: unknown;
  baru: unknown;
  jenis: 'nilai' | 'format-waktu' | 'baris-hilang' | 'kode-kab';
}
export interface ReconcileResult {
  sheets: {
    sheet: string;
    sumber: number;
    tabel: number;
    selisihSel: number;
    barisHilang: number;
    formatWaktu: number;
  }[];
  agregat: Record<string, { sumber: unknown; tabel: unknown; cocok: boolean }>;
  contoh: Diff[];
  ok: boolean;
}

const qi = (s: string) => '"' + s.replace(/"/g, '""') + '"';
const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' || typeof b === 'number') {
    const x = Number(a),
      y = Number(b);
    return String(a).trim() !== '' && String(b).trim() !== '' && Number.isFinite(x) && near(x, y);
  }
  return String(a) === String(b);
}

/** JSON setara (urutan kunci boleh beda tidak dianggap; kolom json menyimpan teks asli) */
function sameJson(a: unknown, b: unknown) {
  if (a === b) return true;
  try {
    return JSON.stringify(JSON.parse(String(a))) === JSON.stringify(JSON.parse(String(b)));
  } catch {
    return false;
  }
}

export async function reconcile(source: GasSource, pool: pg.Pool, sampleMax = 50): Promise<ReconcileResult> {
  const props = await source.props();
  const where = resolveBooks(await source.sheets(), props);
  const res: ReconcileResult = { sheets: [], agregat: {}, contoh: [], ok: true };
  const rejected = new Map<string, Set<number>>();
  const lastRun = await pool.query<{ id: string }>('SELECT id::text FROM etl_run ORDER BY id DESC LIMIT 1');
  if (lastRun.rows[0]) {
    const rj = await pool.query<{ sheet: string; idx: number }>(
      'SELECT sheet, idx FROM etl_reject WHERE run_id = $1 AND alasan NOT LIKE $2',
      [lastRun.rows[0].id, '[sel]%'],
    );
    for (const r of rj.rows) (rejected.get(r.sheet) ?? rejected.set(r.sheet, new Set()).get(r.sheet)!).add(r.idx);
  }
  const push = (d: Diff) => {
    if (res.contoh.length < sampleMax) res.contoh.push(d);
  };

  for (const def of SHEETS) {
    const loc = where(def.sheet, def.book);
    const st = { sheet: def.sheet, sumber: 0, tabel: 0, selisihSel: 0, barisHilang: 0, formatWaktu: 0 };
    res.sheets.push(st);
    const keyCol = def.serial ? 'id' : 'urut';
    const cols = def.cols.map((c) => c.c).concat(def.table === 'log_pengecekan' ? ['kolom'] : []);
    const tq = await pool.query<Record<string, unknown>>(
      `SELECT ${keyCol} AS __k, ${cols.map((c) => (def.cols.find((d) => d.c === c)?.k === 'j' || c === 'kolom' ? `${qi(c)}::text AS ${qi(c)}` : qi(c))).join(', ')} FROM ${qi(def.table)} WHERE ${keyCol} < 1000000000`,
    );
    st.tabel = tq.rowCount ?? 0;
    const byIdx = new Map(tq.rows.map((r) => [Number(r.__k), r]));
    if (!loc) continue;
    let hdr: ReturnType<typeof readHeader> | null = null;
    const rj = rejected.get(def.sheet) ?? new Set<number>();
    for await (const chunk of source.rows(loc.book, def.sheet)) {
      for (const { idx, row } of chunk) {
        if (idx === 0) {
          hdr = readHeader(def, row);
          continue;
        }
        if (!hdr) break;
        if (row.every((v) => v === '' || v === null || v === undefined)) continue;
        if (rj.has(idx)) continue;
        st.sumber++;
        const t = byIdx.get(idx);
        if (!t) {
          st.barisHilang++;
          push({ sheet: def.sheet, idx, kolom: '*', sumber: row.map(plain), baru: null, jenis: 'baris-hilang' });
          continue;
        }
        for (const [i, m] of hdr.map) {
          const exp = expectLegacy(m.k, row[i]);
          const got = fromDb(m.k, t[m.c]);
          if (m.k === 'j' ? sameJson(exp, got) : same(exp, got)) continue;
          if (
            (m.k === 'ts' || m.k === 'tsm') &&
            typeof exp === 'string' &&
            String(got).startsWith(exp.replace('T', ' ').substring(0, 16))
          ) {
            st.formatWaktu++;
            continue;
          }
          if (m.c.startsWith('kode') && typeof row[i] === 'number' && row[i].toFixed(2) === got) continue;
          if (m.c === 'email' && def.sheet === 'Users' && String(exp).trim().toLowerCase() === got) continue;
          st.selisihSel++;
          push({ sheet: def.sheet, idx, kolom: m.h, sumber: exp, baru: got, jenis: 'nilai' });
        }
        if (hdr.flat.size) {
          const o: Record<string, unknown> = {};
          for (const [i, h] of hdr.flat) o[h] = plain(row[i]);
          if (!sameJson(JSON.stringify(o), t.kolom)) {
            st.selisihSel++;
            push({ sheet: def.sheet, idx, kolom: '(kolom datar)', sumber: o, baru: t.kolom, jenis: 'nilai' });
          }
        }
      }
    }
    if (st.selisihSel || st.barisHilang) res.ok = false;
  }

  // agregat (06 §6 butir 2–3)
  const agg = async (
    label: string,
    def: SheetDef,
    sqlExpr: string,
    srcFn: (rows: Record<string, unknown>[]) => unknown,
  ) => {
    const loc = where(def.sheet, def.book);
    if (!loc) return;
    const rows: Record<string, unknown>[] = [];
    let hdr: ReturnType<typeof readHeader> | null = null;
    const rj = rejected.get(def.sheet) ?? new Set<number>();
    for await (const chunk of source.rows(loc.book, def.sheet))
      for (const { idx, row } of chunk) {
        if (idx === 0) {
          hdr = readHeader(def, row);
          continue;
        }
        if (!hdr || rj.has(idx) || row.every((v) => v === '' || v === null || v === undefined)) continue;
        const o: Record<string, unknown> = {};
        for (const [i, m] of hdr.map) o[m.c] = row[i];
        rows.push(o);
      }
    const t = (await pool.query<{ v: unknown }>(`SELECT ${sqlExpr} AS v FROM ${qi(def.table)}`)).rows[0]?.v;
    const s = srcFn(rows);
    const cocok = JSON.stringify(norm(s)) === JSON.stringify(norm(t));
    res.agregat[label] = { sumber: s, tabel: t, cocok };
    if (!cocok) res.ok = false;
  };
  const sum = (c: string) => (rows: Record<string, unknown>[]) => rows.reduce((a, r) => a + (Number(r[c]) || 0), 0);
  const dist = (c: string) => (rows: Record<string, unknown>[]) => {
    const o: Record<string, number> = {};
    rows.forEach((r) => {
      const k = str(r[c]) || '(kosong)';
      o[k] = (o[k] ?? 0) + 1;
    });
    return o;
  };
  const sqlDist = (c: string) =>
    `(SELECT COALESCE(json_object_agg(k, n), '{}') FROM (SELECT COALESCE(NULLIF(${qi(c)}::text, ''), '(kosong)') AS k, count(*) AS n FROM ${'%T'} GROUP BY 1) x)`;
  const D = (def: SheetDef, c: string) => sqlDist(c).replace('%T', qi(def.table));
  await agg('Σ Qty PO', TRANSAKSI, 'COALESCE(sum(qty_po), 0)', sum('qty_po'));
  await agg('Σ Nilai PO', TRANSAKSI, 'COALESCE(sum(nilai_po), 0)', sum('nilai_po'));
  await agg('Σ Qty Kirim', TRANSAKSI, 'COALESCE(sum(qty_kirim), 0)', sum('qty_kirim'));
  await agg('Σ Nilai Tagihan', TRANSAKSI, 'COALESCE(sum(nilai_tagihan), 0)', sum('nilai_tagihan'));
  await agg('Σ Nilai Bayar', TRANSAKSI, 'COALESCE(sum(nilai_bayar), 0)', sum('nilai_bayar'));
  for (const c of ['status_kirim', 'status_tagih', 'status_bayar', 'tahap'])
    await agg(`Distribusi PO ${c}`, TRANSAKSI, D(TRANSAKSI, c), dist(c));
  await agg(
    'Distribusi PO batal',
    TRANSAKSI,
    `(SELECT json_object_agg(k, n) FROM (SELECT CASE WHEN batal THEN 'Ya' ELSE '(kosong)' END AS k, count(*) AS n FROM po GROUP BY 1) x)`,
    (rows) => {
      const o: Record<string, number> = {};
      rows.forEach((r) => {
        const k = String(r.batal) === 'Ya' ? 'Ya' : '(kosong)';
        o[k] = (o[k] ?? 0) + 1;
      });
      return o;
    },
  );
  for (const c of [
    'survey_status',
    'survey_hasil',
    'operasional_status',
    'agen_status',
    'outlet_status',
    'ddms_status',
    'prioritas_2026',
    'status_prioritas',
  ])
    await agg(`Distribusi KDKMP ${c}`, KDKMP, D(KDKMP, c), dist(c));
  return res;
}

function norm(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' && v.trim().startsWith('{')) v = JSON.parse(v) as unknown;
  if (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)))
    return Math.round(Number(v) * 100) / 100;
  if (typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(o)
        .sort()
        .map((k) => [k, Number(o[k])]),
    );
  }
  return v;
}
