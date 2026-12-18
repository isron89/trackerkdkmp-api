/**
 * ETL penuh gas_row -> skema baru, dalam SATU transaksi (E-11): semua tabel tujuan
 * dikosongkan lalu diisi ulang, aman dijalankan berulang. Sumber read only.
 *
 * Kunci jejak: kolom `urut` (tabel ber-kunci) dan `id` (tabel log) = nomor baris
 * sheet asal (idx gas_row)
 */
import type pg from 'pg';
import type { DbVal } from '../legacy/codec.js';
import {
  AGEN,
  ARSIP_SHEETS,
  KDKMP,
  REF_DDMS_WILAYAH,
  SESI,
  SHEETS,
  TRANSAKSI,
  USERS,
  WIL_KAB,
  WIL_KEC,
  type SheetDef,
} from '../legacy/sheets.js';
import type { GasSource } from './source.js';
import { resolveBooks } from './source.js';
import { keyOf, plain, readHeader, transformRow, type Reject, type RowOut } from './transform.js';
import { legacyHash } from '../lib/legacyHash.js';

export interface SheetSummary {
  sheet: string;
  table: string;
  book: string | null;
  bookFallback?: boolean;
  barisSumber: number;
  dimuat: number;
  kosong: number;
  ditolak: number;
  kolomTakDikenal: string[];
  kolomHilang: string[];
}
export interface EtlSummary {
  runId?: string;
  sumber: string;
  mulai: string;
  selesai?: string;
  sheets: SheetSummary[];
  arsip: { sheet: string; baris: number }[];
  props: { pin: number; sesi: number; lain: number; rahasiaCocok: Record<string, boolean | null> };
  files: { file: number; folder: number };
  rejects: { blokir: number; sel: number; peringatan: number };
  blokir: boolean;
}

/** kode kab/kec yang terbaca sebagai angka (11.1 → '11.10'), padanan kabCode_ (Code.gs:1499) */
const KAB_COLS: [SheetDef, string][] = [
  [AGEN, 'kode_kab'],
  [WIL_KAB, 'kode'],
  [WIL_KEC, 'kode_kab'],
  [REF_DDMS_WILAYAH, 'kode_kab'],
];
function kabFix(def: SheetDef, out: RowOut, raw: Record<string, unknown>) {
  for (const [d, c] of KAB_COLS) if (d === def && typeof raw[c] === 'number') out.values[c] = raw[c].toFixed(2);
}

const qi = (s: string) => '"' + s.replace(/"/g, '""') + '"';

async function insertRows(client: pg.PoolClient, table: string, cols: string[], rows: DbVal[][]) {
  if (!rows.length) return;
  const per = Math.max(1, Math.floor(60000 / cols.length));
  for (let i = 0; i < rows.length; i += per) {
    const part = rows.slice(i, i + per);
    const params: DbVal[] = [];
    const tuples = part.map((r) => {
      const ph = r.map((v) => {
        params.push(v);
        return '$' + params.length;
      });
      return '(' + ph.join(',') + ')';
    });
    await client.query(`INSERT INTO ${qi(table)} (${cols.map(qi).join(',')}) VALUES ${tuples.join(',')}`, params);
  }
}

export interface EtlOptions {
  /** nilai rahasia sistem baru untuk dicocokkan dengan sumber */
  secrets?: { AUTH_SALT?: string; IDX_KEY_SECRET?: string };
  /** jalankan semua langkah lalu ROLLBACK (uji coba) */
  dryRun?: boolean;
  log?: (msg: string) => void;
  /** dipanggil sebelum COMMIT/ROLLBACK dengan data sudah termuat (precheck memakai ini) */
  inspect?: (client: pg.PoolClient, S: EtlSummary) => Promise<void>;
}

const TARGET_TABLES = [
  ...SHEETS.map((s) => s.table),
  'user_pin',
  'app_prop',
  'gcs_file',
  'gcs_folder',
  'arsip_sheet',
  'arsip_kolom',
];

export async function runEtl(source: GasSource, pool: pg.Pool, opt: EtlOptions = {}): Promise<EtlSummary> {
  const log = opt.log ?? (() => {});
  const S: EtlSummary = {
    sumber: source.describe(),
    mulai: new Date().toISOString(),
    sheets: [],
    arsip: [],
    props: { pin: 0, sesi: 0, lain: 0, rahasiaCocok: {} },
    files: { file: 0, folder: 0 },
    rejects: { blokir: 0, sel: 0, peringatan: 0 },
    blokir: false,
  };
  const rejects: Reject[] = [];
  const props = await source.props();
  const sheets = await source.sheets();
  const where = resolveBooks(sheets, props);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`TRUNCATE ${TARGET_TABLES.map(qi).join(', ')} RESTART IDENTITY CASCADE`);

    const kdkmpIds = new Set<string>();
    const sesiKeys = new Set<string>();
    for (const def of SHEETS) {
      const loc = where(def.sheet, def.book);
      const sum: SheetSummary = {
        sheet: def.sheet,
        table: def.table,
        book: loc?.book ?? null,
        barisSumber: 0,
        dimuat: 0,
        kosong: 0,
        ditolak: 0,
        kolomTakDikenal: [],
        kolomHilang: [],
      };
      if (loc?.fallback) sum.bookFallback = true;
      S.sheets.push(sum);
      if (!loc) continue;
      log(`${def.sheet} ← ${loc.book}`);
      let hdr: ReturnType<typeof readHeader> | null = null;
      const out: RowOut[] = [];
      const before = rejects.length;
      for await (const chunk of source.rows(loc.book, def.sheet)) {
        for (const { idx, row } of chunk) {
          if (idx === 0) {
            hdr = readHeader(def, row);
            sum.kolomTakDikenal = [...hdr.unknown.values()];
            sum.kolomHilang = hdr.missing;
            continue;
          }
          if (!hdr) throw new Error(`${def.sheet}: baris header tidak ditemukan`);
          sum.barisSumber++;
          const n0 = rejects.length;
          const r = transformRow(def, hdr, idx, row, rejects);
          if (!r) {
            if (rejects.length === n0) sum.kosong++;
            continue;
          }
          const raw: Record<string, unknown> = {};
          for (const [i, m] of hdr.map) raw[m.c] = row[i];
          kabFix(def, r, raw);
          out.push(r);
        }
      }
      // ganda pada kunci
      if (def.key) {
        const groups = new Map<string, RowOut[]>();
        for (const r of out) {
          const k = keyOf(def, r.values);
          const g = groups.get(k);
          if (g) g.push(r);
          else groups.set(k, [r]);
        }
        const drop = new Set<RowOut>();
        for (const [k, g] of groups) {
          if (g.length < 2) continue;
          if (def === USERS || def === SESI) {
            // kode lama: baris terakhir menang (usersMap_ menimpa o[e]); baris sebelumnya dicatat
            g.slice(0, -1).forEach((r) => {
              drop.add(r);
              rejects.push({
                sheet: def.sheet,
                idx: r.idx,
                severity: 'peringatan',
                alasan: `ganda (${k}); baris terakhir dipakai, sama dengan aplikasi lama`,
                data: r.values,
              });
            });
          } else
            g.forEach((r) => {
              drop.add(r);
              rejects.push({
                sheet: def.sheet,
                idx: r.idx,
                severity: 'blokir',
                alasan: `kunci ganda: ${k.split('\u0001').join(' / ')}`,
                data: r.values,
              });
            });
        }
        if (drop.size) out.splice(0, out.length, ...out.filter((r) => !drop.has(r)));
      }
      if (def === TRANSAKSI) {
        // T-01: No PO + ID KDKMP unik; PO harus menunjuk KDKMP yang ada
        const seen = new Map<string, RowOut[]>();
        for (const r of out) {
          const k = String(r.values.no_po) + '\u0001' + String(r.values.kdkmp_id);
          seen.set(k, [...(seen.get(k) ?? []), r]);
        }
        const bad = new Set<RowOut>();
        for (const [k, g] of seen)
          if (g.length > 1)
            g.forEach((r) => {
              bad.add(r);
              rejects.push({
                sheet: def.sheet,
                idx: r.idx,
                severity: 'blokir',
                alasan: `T-01 No PO + ID KDKMP ganda: ${k.replace('\u0001', ' / ')}`,
                data: r.values,
              });
            });
        for (const r of out)
          if (!bad.has(r) && !kdkmpIds.has(String(r.values.kdkmp_id))) {
            bad.add(r);
            rejects.push({
              sheet: def.sheet,
              idx: r.idx,
              severity: 'blokir',
              alasan: `ID KDKMP tidak ada di master: ${String(r.values.kdkmp_id)}`,
              data: r.values,
            });
          }
        if (bad.size) out.splice(0, out.length, ...out.filter((r) => !bad.has(r)));
      }
      if (def === KDKMP) out.forEach((r) => kdkmpIds.add(String(r.values.id)));
      if (def === SESI) out.forEach((r) => sesiKeys.add(String(r.values.key)));
      sum.ditolak = rejects.slice(before).filter((x) => x.severity === 'blokir').length;

      const cols = def.cols.map((c) => c.c).concat(def.table === 'log_pengecekan' ? ['kolom'] : []);
      const keyCol = def.serial ? 'id' : 'urut';
      await insertRows(
        client,
        def.table,
        [keyCol, ...cols],
        out.map((r) => [r.idx, ...cols.map((c) => r.values[c] ?? null)]),
      );
      const ex = out.filter((r) => r.extra);
      await insertRows(
        client,
        'arsip_kolom',
        ['sheet', 'idx', 'data'],
        ex.map((r) => [def.sheet, r.idx, JSON.stringify(r.extra)]),
      );
      if (def.serial)
        await client.query(
          `SELECT setval(pg_get_serial_sequence($1, 'id'), GREATEST((SELECT COALESCE(max(id), 0) FROM ${qi(def.table)}), 1))`,
          [def.table],
        );
      sum.dimuat = out.length;
    }

    // sheet arsip (T-10)
    for (const s of sheets) {
      const base = s.name.replace(/ \(\d{4}-\d{2}-\d{2}\)$/, '');
      if (!ARSIP_SHEETS.includes(base) && !ARSIP_SHEETS.includes(s.name)) continue;
      const rows: (string | number)[][] = [];
      for await (const chunk of source.rows(s.book, s.name))
        for (const { idx, row } of chunk)
          rows.push([s.book + '/' + s.name, idx, JSON.stringify(row.map(plain))] as never);
      await insertRows(client, 'arsip_sheet', ['sheet', 'idx', 'data'], rows);
      S.arsip.push({ sheet: s.book + '/' + s.name, baris: rows.length });
    }

    // Script Properties
    const pins: DbVal[][] = [];
    const ses: DbVal[][] = [];
    const lain: DbVal[][] = [];
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('PIN_')) {
        try {
          JSON.parse(v);
          pins.push([k, v]);
        } catch {
          rejects.push({ sheet: 'gas_prop', idx: -1, severity: 'sel', alasan: 'PIN rusak (JSON)', data: { k } });
        }
      } else if (k.startsWith('S_')) {
        if (sesiKeys.has(k)) continue;
        try {
          const o = JSON.parse(v) as { e?: string; x?: number; m?: string; t?: number };
          if (o.e && o.x)
            ses.push([k, String(o.e).trim().toLowerCase(), o.x, o.m === 'pin' ? 'pin' : 'otp', null, o.t ?? null]);
        } catch {
          /* sesi rusak: diabaikan, pengguna cukup login ulang */
        }
      } else if (k === 'AUTH_SALT' || k === 'IDX_KEY_SECRET') {
        const mine = opt.secrets?.[k];
        S.props.rahasiaCocok[k] = mine === undefined ? null : legacyHash('x', mine) === legacyHash('x', v);
      } else lain.push([k, v]);
    }
    await insertRows(client, 'user_pin', ['pin_key', 'data'], pins);
    await insertRows(client, 'sessions', ['key', 'email', 'kedaluwarsa', 'metode', 'dibuat', 'dibuat_ms'], ses);
    await insertRows(client, 'app_prop', ['k', 'v'], lain);
    S.props.pin = pins.length;
    S.props.sesi = ses.length + (S.sheets.find((x) => x.sheet === SESI.sheet)?.dimuat ?? 0);
    S.props.lain = lain.length;
    if (S.props.rahasiaCocok.AUTH_SALT === false)
      rejects.push({
        sheet: 'gas_prop',
        idx: -1,
        severity: 'blokir',
        alasan: 'AUTH_SALT sistem baru berbeda dengan sumber: PIN & sesi lama tidak akan cocok',
        data: null,
      });

    const files = await source.files();
    await insertRows(
      client,
      'gcs_file',
      ['id', 'name', 'mime', 'size', 'folder', 'created', 'trashed'],
      files.map((f) => [
        f.id,
        f.name,
        f.mime,
        f.size === null ? null : Number(f.size),
        f.folder,
        f.created ? new Date(f.created).toISOString() : null,
        !!f.trashed,
      ]),
    );
    const folders = await source.folders();
    await insertRows(
      client,
      'gcs_folder',
      ['id', 'name', 'parent'],
      folders.map((f) => [f.id, f.name, f.parent]),
    );
    S.files = { file: files.length, folder: folders.length };

    for (const r of rejects) S.rejects[r.severity]++;
    S.blokir = S.rejects.blokir > 0;
    S.selesai = new Date().toISOString();

    if (opt.inspect) await opt.inspect(client, S);
    if (opt.dryRun) await client.query('ROLLBACK');
    else await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  // catatan jalannya ETL (di luar transaksi data, tetap tersimpan walau dry-run)
  const run = await pool.query<{ id: string }>(
    'INSERT INTO etl_run (mulai, selesai, sumber, mode, ringkasan) VALUES ($1, now(), $2, $3, $4) RETURNING id::text',
    [S.mulai, S.sumber, opt.dryRun ? 'uji' : 'penuh', JSON.stringify(S)],
  );
  S.runId = run.rows[0]!.id;
  const rc = await pool.connect();
  try {
    await insertRows(
      rc,
      'etl_reject',
      ['run_id', 'sheet', 'idx', 'alasan', 'data'],
      rejects.map((r) => [S.runId!, r.sheet, r.idx, `[${r.severity}] ${r.alasan}`, JSON.stringify(r.data)]),
    );
  } finally {
    rc.release();
  }
  return S;
}
