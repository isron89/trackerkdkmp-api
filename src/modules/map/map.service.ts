/**
 * SIMELON, MAP harian, rekap bulanan, profil gerai, monitoring stok (Trx.gs:813–1250, 1588–1650)
 * + setTargetGerai (Auth.gs api0_). Logika disalin; penyimpanan per lokasi = satu baris map_harian_meta.
 */
import { sql } from 'kysely';
import { appendRow, appendRows, readSheet, updateRow, type LRow } from '../../legacy/book.js';
import { str, tgl10 } from '../../legacy/gas.js';
import { KDKMP, MAP_HARIAN, MAP_REKAP_BULANAN, SIMELON, STOK_TL } from '../../legacy/sheets.js';
import { audit, cfg, cfgSet, simelonAll } from '../core/data.js';
import { fail, now, type Ctx, type LUser } from '../core/ctx.js';
import { inScope } from '../core/scope.js';
import { currentIndex } from '../lokasi/index.service.js';
import { getDetail } from '../lokasi/lokasi.service.js';
import { bulkDate, type Obj } from '../trx/trx.util.js';
import { bulkStok } from '../trx/trx.service.js';

type Day = [string, number, number, number | null];
type Arc = [string, number, number, number, string, number, number, number];

const MAPH_MAX = 62;
const MAPH_TRIM = 35;
const MAPH_BLN = 36;
const MAPH_VIEW = 30;

const jsonArr = <T>(s: unknown): T[] => {
  try {
    const v = JSON.parse(str(s) || '[]') as unknown;
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
};
export const ymdAdd = (s: string, d: number) => {
  const t = new Date(s + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().substring(0, 10);
};
const numIn = (v: unknown) => {
  if (v === '' || v == null) return 0;
  if (typeof v === 'number') return v;
  const t = str(v)
    .trim()
    .replace(/\s/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
const summary = (res: Obj[]) => {
  const sum: Record<string, number | string> = { total: res.length, tambah: 0, ubah: 0, sama: 0, lewati: 0, error: 0 };
  res.forEach((r) => (sum[str(r.aksi).toLowerCase()] = (sum[str(r.aksi).toLowerCase()] as number) + 1));
  return sum;
};
async function masterById(c: Ctx) {
  const M: Record<string, LRow> = {};
  (await readSheet(c.db, KDKMP)).forEach((r) => {
    const id = str(r.ID).trim();
    if (id) M[id] = r;
  });
  return M;
}

/* ---------------- SIMELON ---------------- */

/** getSimelon_ (Trx.gs:833) */
export async function getSimelon(c: Ctx, u: LUser) {
  const a = await simelonAll(c);
  const rows: Record<string, number[]> = {};
  for (const id of Object.keys(a.rows)) {
    const r = a.rows[id]!;
    if (await inScope(c, u, r[5], r[6], id)) rows[id] = r.slice(0, 5) as number[];
  }
  return { ts: a.ts, tgl: a.tgl, by: a.by, rows, target: Number(await cfg(c, 'TARGET_TBG_GERAI', '300')) || 300 };
}

/** bulkSimelon_ (Trx.gs:839) */
export async function bulkSimelon(c: Ctx, rows0: unknown, commit: boolean, u: LUser, tgl: unknown) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 40000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const M = await masterById(c);
  const old = (await simelonAll(c)).rows;
  const res: Obj[] = [];
  const seen: Record<string, number> = {};
  const keep: Obj[] = [];
  rows.forEach((r0, ri) => {
    const r = r0 ?? {};
    const id = str(r['ID KDKMP'] || '').trim();
    const o: Obj = { baris: r._baris || ri + 2, id, nama: str(r['Nama KDKMP'] || ''), aksi: '', pesan: '' };
    if (!id) return;
    const mr = M[id];
    if (!mr) return void res.push({ ...o, aksi: 'Error', pesan: 'ID Tracker tidak ditemukan di data KDKMP' });
    o.nama = str(mr['Nama Koperasi']);
    if (seen[id]) return void res.push({ ...o, aksi: 'Lewati', pesan: 'Duplikat baris ' + seen[id] });
    seen[id] = o.baris as number;
    const v = [
      numIn(r['Qty PO']),
      numIn(r['H-1']),
      numIn(r['H-0']),
      numIn(r['H+1']),
      numIn(r['Total Penyaluran']),
      numIn(r['Sisa']),
    ];
    if (v.some((x) => isNaN(x) || x < 0))
      return void res.push({
        ...o,
        aksi: 'Error',
        pesan: 'Qty PO / H-1 / H-0 / H+1 / Total Penyaluran harus angka ≥ 0',
      });
    if (v[4]! > v[0]! && v[0]! > 0) o.warn = 'Total penyaluran melebihi qty PO';
    const p = old[id];
    o.aksi = !p
      ? 'Tambah'
      : p[0] === v[0] && p[1] === v[1] && p[2] === v[2] && p[3] === v[3] && p[4] === v[4]
        ? 'Sama'
        : 'Ubah';
    o.pesan =
      'PO ' +
      v[0] +
      ' • tersalur ' +
      v[4] +
      (p && o.aksi === 'Ubah' ? ' (sebelumnya ' + p[4] + ')' : '') +
      ' • H-1 ' +
      v[1] +
      ' • H-0 ' +
      v[2] +
      ' • H+1 ' +
      v[3];
    res.push(o);
    keep.push({
      'ID KDKMP': id,
      'Nama KDKMP': o.nama,
      'ID Reg DDMS': str(r['ID Reg DDMS'] || ''),
      'Qty PO': v[0],
      'H-1': v[1],
      'H-0': v[2],
      'H+1': v[3],
      'Total Penyaluran': v[4],
      Sisa: v[5] || Math.max(v[0]! - v[4]!, 0),
      Regional: str(mr.Regional),
      SAM: str(mr.SAM),
      SBM: str(mr.SBM),
    });
  });
  const sum = summary(res);
  sum.hilang = Object.keys(old).filter((id) => !seen[id]).length;
  sum.tersalur = keep.reduce((a, r) => a + (r['Total Penyaluran'] as number), 0);
  if (commit && keep.length) {
    await c.locked(async (t) => {
      await sql`DELETE FROM simelon`.execute(t.db);
      await appendRows(t.db, SIMELON, keep);
      const ts = now(t);
      await cfgSet(t, 'SIMELON_TS', ts, '');
      await cfgSet(t, 'SIMELON_BY', u.Nama || u.Email, '');
      await cfgSet(t, 'SIMELON_TGL', str(tgl || ts.substring(0, 10)), '');
      await audit(
        t,
        u.Email,
        u.Nama,
        'UNGGAH SIMELON',
        '',
        keep.length + ' KDKMP • tersalur ' + sum.tersalur + ' tabung',
      );
    });
    c.memo.clear();
  }
  return { commit, summary: sum, rows: res, sim: commit ? await getSimelon(c, u) : null };
}

/* ---------------- MAP harian ---------------- */

function maphMonth(L: Day[], B: Record<string, Arc>, ym: string) {
  let t = 0;
  let s = 0;
  let k: number | null = null;
  let a = false;
  const b = B && B[ym];
  if (b) {
    t += b[1];
    s += b[2];
    k = b[3];
    a = true;
  }
  L.forEach((x) => {
    if (x[0].substring(0, 7) === ym) {
      t += x[1];
      s += x[2];
      k = x[3];
      a = true;
    }
  });
  return { t, s, k: k || 0, a };
}
/** maphBulanan_ (Trx.gs:1031) */
export function maphBulanan(L: Day[], Barr: Arc[]): number[][] | (string | number)[][] {
  const o: Record<string, (string | number)[]> = {};
  (Barr || []).forEach((b) => (o[b[0]] = [b[0], b[1], b[2], b[3], b[5] || 0, b[6] || 0]));
  (L || []).forEach((x) => {
    const ym = x[0].substring(0, 7);
    const m = (o[ym] ??= [ym, 0, 0, 0, 0, 0]);
    m[1] = (m[1] as number) + x[1];
    m[2] = (m[2] as number) + x[2];
    m[3] = x[3] as number;
    m[4] = (m[4] as number) + 1;
    if (x[1] > 0) m[5] = (m[5] as number) + 1;
  });
  return Object.keys(o)
    .sort()
    .map((k) => o[k]!)
    .slice(-MAPH_BLN);
}
function maphTrim(L: Day[], B: Record<string, Arc>) {
  if (L.length <= MAPH_MAX) return false;
  L.splice(0, L.length - MAPH_TRIM).forEach((x) => {
    const ym = x[0].substring(0, 7);
    const b = (B[ym] ??= [ym, 0, 0, 0, '', 0, 0, 0]);
    const bit = 1 << (Number(x[0].substring(8, 10)) - 1);
    if (b[7] & bit) return;
    b[1] += x[1];
    b[2] += x[2];
    b[5]++;
    if (x[1] > 0) b[6]++;
    b[7] |= bit;
    if (x[0] >= b[4]) {
      b[3] = x[3] as number;
      b[4] = x[0];
    }
  });
  const ks = Object.keys(B).sort();
  ks.slice(0, Math.max(ks.length - MAPH_BLN, 0)).forEach((k) => delete B[k]);
  return true;
}
const bmap = (arr: Arc[]) => Object.fromEntries((arr || []).map((b) => [b[0], b])) as Record<string, Arc>;
const barr = (B: Record<string, Arc>) =>
  Object.keys(B)
    .sort()
    .map((k) => B[k]!);

/** mapHarianOf_ (Trx.gs:1056) */
export async function mapHarianOf(c: Ctx, id: string) {
  const r = (await readSheet(c.db, MAP_HARIAN, { where: sql`kdkmp_id = ${id}`, limit: 1 }))[0];
  return r ? { d: jsonArr<Day>(r.Data), b: jsonArr<Arc>(r.Bulanan) } : { d: [] as Day[], b: [] as Arc[] };
}

/** maprApply_ (Trx.gs:1169) */
async function maprApply(c: Ctx, delta: Record<string, number[]>, ts: string) {
  const ks = Object.keys(delta).filter((k) => {
    const d = delta[k]!;
    return d[0] || d[1] || d[2] || d[3];
  });
  if (!ks.length) return;
  const v = (await readSheet(c.db, MAP_REKAP_BULANAN)).map(
    (r) =>
      [
        str(r.Bulan),
        str(r.SBM),
        Number(r.Penerimaan),
        Number(r.Penyaluran),
        Number(r['Stok Akhir']),
        Number(r.Lokasi),
        str(r.Diperbarui),
      ] as (string | number)[],
  );
  const at: Record<string, number> = {};
  v.forEach((r, i) => (at[str(r[0]) + '|' + str(r[1])] = i));
  ks.forEach((k) => {
    const d = delta[k]!;
    let i = at[k];
    if (i === undefined) {
      const p = k.split('|');
      at[k] = i = v.length;
      v.push([p[0]!, p.slice(1).join('|'), 0, 0, 0, 0, '']);
    }
    const r = v[i]!;
    r[2] = Number(r[2]) + d[0]!;
    r[3] = Number(r[3]) + d[1]!;
    r[4] = Number(r[4]) + d[2]!;
    r[5] = Number(r[5]) + d[3]!;
    r[6] = ts;
  });
  await writeRekap(
    c,
    v
      .filter((r) => Number(r[5]) > 0 || Number(r[2]) || Number(r[3]))
      .sort((a, b) => str(a[0]).localeCompare(str(b[0])) || str(a[1]).localeCompare(str(b[1]))),
  );
}
async function writeRekap(c: Ctx, v: (string | number)[][]) {
  await sql`DELETE FROM map_rekap_bulanan`.execute(c.db);
  await appendRows(
    c.db,
    MAP_REKAP_BULANAN,
    v.map((r) => ({
      Bulan: r[0],
      SBM: r[1],
      Penerimaan: r[2],
      Penyaluran: r[3],
      'Stok Akhir': r[4],
      Lokasi: r[5],
      Diperbarui: r[6],
    })),
  );
}

/** rebuildMapRekap_ (Trx.gs:1184) */
export async function rebuildMapRekap(c: Ctx) {
  const ts = now(c);
  const sb: Record<string, string> = {};
  (await readSheet(c.db, KDKMP, { headers: ['ID', 'SBM'] })).forEach(
    (r) => (sb[str(r.ID).trim()] = str(r.SBM || '').trim()),
  );
  const H = await readSheet(c.db, MAP_HARIAN);
  const agg: Record<string, (string | number)[]> = {};
  H.forEach((r) => {
    const id = str(r['ID KDKMP']).trim();
    if (!id) return;
    const sbm = sb[id] || '(tanpa SBM)';
    maphBulanan(jsonArr<Day>(r.Data), jsonArr<Arc>(r.Bulanan)).forEach((x) => {
      const k = str(x[0]) + '|' + sbm;
      const t = (agg[k] ??= [x[0]!, sbm, 0, 0, 0, 0, ts]);
      t[2] = (t[2] as number) + (x[1] as number);
      t[3] = (t[3] as number) + (x[2] as number);
      t[4] = (t[4] as number) + (x[3] as number);
      t[5] = (t[5] as number) + 1;
    });
  });
  const out = Object.keys(agg)
    .sort()
    .map((k) => agg[k]!);
  await writeRekap(c, out);
  return { baris: out.length, lokasi: H.length };
}

/** bulkMapHarian_ (Trx.gs:1064) */
export async function bulkMapHarian(c: Ctx, rows0: unknown, commit: boolean, u: LUser) {
  const rows = (Array.isArray(rows0) ? rows0.slice(0, 200000) : []) as Obj[];
  if (!rows.length) fail('Tidak ada baris data.');
  const M = await masterById(c);
  const byReg: Record<string, string[]> = {};
  Object.entries(M).forEach(([id0, r]) => {
    const rg = str(r['DDMS No Registrasi'] || '').replace(/\D/g, '');
    if (rg) (byReg[rg] ??= []).push(id0);
  });
  const hariIni = now(c).substring(0, 10);
  const res: Obj[] = [];
  const data: Record<string, Record<string, { baris: number; v: (number | null)[]; o: Obj }>> = {};
  for (let ri = 0; ri < rows.length; ri++) {
    const r = rows[ri] ?? {};
    const o: Obj = { baris: r._baris || ri + 2, id: str(r['ID KDKMP'] || '').trim(), nama: '', aksi: '', pesan: '' };
    const reg = str(r['ID Reg DDMS'] || '').replace(/\D/g, '');
    if (!o.id && !reg) continue;
    if (!o.id) {
      const cc = byReg[reg] || [];
      if (cc.length === 1) o.id = cc[0];
      else {
        res.push({
          ...o,
          aksi: 'Error',
          nama: reg,
          pesan: cc.length
            ? 'ID Reg DDMS dipakai ' + cc.length + ' lokasi — isi ID Tracker'
            : 'ID Reg DDMS ' + reg + ' belum tercatat di tracker (unggah No. Registrasi DDMS dulu)',
        });
        continue;
      }
    }
    const id = o.id as string;
    const mr = M[id];
    if (!mr) {
      res.push({ ...o, aksi: 'Error', pesan: 'ID Tracker tidak ditemukan' });
      continue;
    }
    o.nama = str(mr['Nama Koperasi']);
    if (!(await inScope(c, u, str(mr.SAM), str(mr.SBM), id))) {
      res.push({ ...o, aksi: 'Error', pesan: 'KDKMP di luar cakupan akun Anda' });
      continue;
    }
    const tg = bulkDate(r['Tanggal']);
    if (!tg) {
      res.push({ ...o, aksi: 'Error', pesan: 'Tanggal tidak dikenal (pakai yyyy-mm-dd atau dd/mm/yyyy)' });
      continue;
    }
    if (tg > hariIni) {
      res.push({ ...o, aksi: 'Error', pesan: 'Tanggal ' + tg + ' belum terjadi' });
      continue;
    }
    const v = [
      numIn(r['Penerimaan']),
      numIn(r['Penyaluran']),
      r['Stok Akhir'] === '' || r['Stok Akhir'] == null ? null : numIn(r['Stok Akhir']),
    ];
    if (isNaN(v[0]!) || isNaN(v[1]!) || (v[2] !== null && isNaN(v[2]!)) || v[0]! < 0 || v[1]! < 0) {
      res.push({ ...o, aksi: 'Error', pesan: 'Penerimaan / penyaluran / stok harus angka ≥ 0' });
      continue;
    }
    const d = (data[id] ??= {});
    if (d[tg]) {
      res.push({
        ...o,
        aksi: 'Lewati',
        pesan: 'Tanggal ' + tg + ' dobel untuk lokasi ini (baris ' + d[tg].baris + ')',
      });
      continue;
    }
    d[tg] = { baris: o.baris as number, v, o };
    o.aksi = 'Tambah';
    o.pesan = tg + ' • terima ' + v[0] + ' • salur ' + v[1] + ' • stok ' + (v[2] === null ? '(hitung)' : v[2]);
    res.push(o);
  }
  const ids = Object.keys(data);
  const ex = ids.length ? await readSheet(c.db, MAP_HARIAN, { where: sql`kdkmp_id IN (${sql.join(ids)})` }) : [];
  const rowOf: Record<string, LRow> = {};
  ex.forEach((r) => {
    const id = str(r['ID KDKMP']).trim();
    if (id && !rowOf[id]) rowOf[id] = r;
  });
  const cur: Record<string, Day[]> = {};
  ids.forEach((id) => (cur[id] = rowOf[id] ? jsonArr<Day>(rowOf[id].Data) : []));
  const arch: Record<string, Record<string, Arc>> = {};
  ids.forEach((id) => (arch[id] = rowOf[id] ? bmap(jsonArr<Arc>(rowOf[id].Bulanan)) : {}));

  const outD: Record<string, Day[]> = {};
  const outB: Record<string, Arc[]> = {};
  let nInc = 0;
  const delta: Record<string, number[]> = {};
  ids.forEach((id) => {
    const old = cur[id]!;
    const B = arch[id]!;
    const first = old.length ? old[0]![0] : '';
    const mp: Record<string, Day> = {};
    const yms: Record<string, 1> = {};
    old.forEach((x) => (mp[x[0]] = x));
    Object.keys(data[id]!).forEach((tg) => {
      const x = data[id]![tg]!;
      const prev = mp[tg];
      const ym = tg.substring(0, 7);
      const bit = 1 << (Number(tg.substring(8, 10)) - 1);
      if (!prev && first && tg < first && B[ym] && B[ym][7] & bit) {
        x.o.aksi = 'Error';
        x.o.pesan = tg + ' sudah masuk arsip bulanan (lebih dari ±2 bulan) — tidak bisa diubah lagi';
        delete data[id]![tg];
        return;
      }
      if (prev) {
        const same = prev[1] === x.v[0] && prev[2] === x.v[1] && (x.v[2] === null || prev[3] === x.v[2]);
        x.o.aksi = same ? 'Sama' : 'Ubah';
        if (!same)
          x.o.pesan =
            str(x.o.pesan) + ' (sebelumnya terima ' + prev[1] + ', salur ' + prev[2] + ', stok ' + prev[3] + ')';
      }
      mp[tg] = [tg, x.v[0]!, x.v[1]!, x.v[2]!];
      yms[ym] = 1;
    });
    if (!Object.keys(data[id]!).length) return;
    const L = Object.keys(mp)
      .sort()
      .map((k) => mp[k]!.slice() as Day);
    const bk = Object.keys(B).sort();
    let pv: number | null = null;
    for (let j = bk.length - 1; j >= 0; j--)
      if (B[bk[j]!]![4] && (!L.length || B[bk[j]!]![4] < L[0]![0])) {
        pv = B[bk[j]!]![3];
        break;
      }
    L.forEach((x) => {
      const hit = pv === null ? null : pv + x[1] - x[2];
      if (x[3] === null || x[3] === undefined) x[3] = hit === null ? Math.max(x[1] - x[2], 0) : Math.max(hit, 0);
      else if (hit !== null && Math.abs(hit - x[3]) > 0.5 && data[id]![x[0]]) {
        data[id]![x[0]]!.o.warn = 'Stok MAP ' + x[3] + ' ≠ hitungan ' + hit + ' (stok kemarin + terima − salur)';
        nInc++;
      }
      pv = x[3];
    });
    const sbm = str(M[id]!.SBM) || '(tanpa SBM)';
    Object.keys(yms).forEach((ym) => {
      const a = maphMonth(old, B, ym);
      const b = maphMonth(L, B, ym);
      const dd = (delta[ym + '|' + sbm] ??= [0, 0, 0, 0]);
      dd[0]! += b.t - a.t;
      dd[1]! += b.s - a.s;
      dd[2]! += b.k - a.k;
      dd[3]! += (b.a ? 1 : 0) - (a.a ? 1 : 0);
    });
    if (maphTrim(L, B)) outB[id] = barr(B);
    outD[id] = L;
  });
  const sum = summary(res);
  sum.lokasi = Object.keys(outD).length;
  sum.tidakKonsisten = nInc;
  let tgs: string[] = [];
  Object.keys(data).forEach((id) => (tgs = tgs.concat(Object.keys(data[id]!))));
  tgs.sort();
  sum.dari = tgs[0] || '';
  sum.sampai = tgs[tgs.length - 1] || '';
  if (commit && Object.keys(outD).length) {
    await c.locked(async (t) => {
      const ts = now(t);
      const adaRekap =
        (await sql<{ n: number }>`SELECT count(*)::int AS n FROM map_rekap_bulanan`.execute(t.db)).rows[0]!.n > 0;
      for (const id of Object.keys(outD)) {
        const L = outD[id]!;
        const row: Obj = {
          Data: JSON.stringify(L),
          'Tgl Awal': L.length ? L[0]![0] : '',
          'Tgl Akhir': L.length ? L[L.length - 1]![0] : '',
          Diperbarui: ts,
        };
        if (rowOf[id]) {
          if (outB[id]) row.Bulanan = JSON.stringify(outB[id]);
          await updateRow(t.db, MAP_HARIAN, rowOf[id]._row, row);
        } else
          await appendRow(t.db, MAP_HARIAN, {
            'ID KDKMP': id,
            ...row,
            Bulanan: outB[id] ? JSON.stringify(outB[id]) : '',
          });
      }
      if (adaRekap || ex.length) await maprApply(t, delta, ts);
      else await rebuildMapRekap(t);
      const stok = Object.keys(outD).map((id) => {
        const L = outD[id]!;
        const z = L[L.length - 1]!;
        return { 'ID KDKMP': id, 'Stok In Hand': z[3], 'Tgl Stok': z[0] };
      });
      try {
        await bulkStok(t, stok, true, u);
      } catch (e) {
        t.log.warn({ err: e }, 'stok MAP dari harian gagal');
      }
      await audit(
        t,
        u.Email,
        u.Nama,
        'UNGGAH MAP HARIAN',
        '',
        sum.lokasi + ' lokasi • ' + str(sum.dari) + ' s.d. ' + str(sum.sampai),
      );
    });
    c.memo.clear();
  }
  return { commit, summary: sum, rows: res };
}

/** getMapTren_ (Trx.gs:1208) */
export async function getMapTren(c: Ctx, u: LUser) {
  const nRekap = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM map_rekap_bulanan`.execute(c.db)).rows[0]!.n;
  if (!nRekap) {
    const nH = (await sql<{ n: number }>`SELECT count(*)::int AS n FROM map_harian_meta`.execute(c.db)).rows[0]!.n;
    if (!nH) return { rows: [], ts: '' };
    await c.locked((t) => rebuildMapRekap(t));
  }
  const samOf: Record<string, string> = {};
  (await currentIndex(c)).forEach((r) => {
    if (r[8] && !samOf[r[8] as string]) samOf[r[8] as string] = r[7] as string;
  });
  let ts = '';
  const rows: (string | number)[][] = [];
  for (const r of await readSheet(c.db, MAP_REKAP_BULANAN)) {
    const ym = str(r.Bulan);
    const sbm = str(r.SBM);
    if (!(await inScope(c, u, samOf[sbm] || '', sbm, ''))) continue;
    rows.push([
      ym,
      sbm,
      Number(r.Penerimaan) || 0,
      Number(r.Penyaluran) || 0,
      Number(r['Stok Akhir']) || 0,
      Number(r.Lokasi) || 0,
    ]);
    if (str(r.Diperbarui) > ts) ts = str(r.Diperbarui);
  }
  return { rows, ts };
}

/** harianSummary_ (Trx.gs:1222) */
export function harianSummary(L: Day[], hari: number) {
  if (!L || !L.length) return null;
  const last = L[L.length - 1]![0];
  const from = hari ? ymdAdd(last, -hari + 1) : L[0]![0];
  const W = L.filter((x) => x[0] >= from);
  let terima = 0;
  let kirim = 0;
  let salur = 0;
  let d2: string | null = null;
  let firstIn: string | null = null;
  L.forEach((x) => {
    if (x[1] > 0) {
      terima += x[1];
      kirim++;
      if (!firstIn) firstIn = x[0];
      d2 = x[0];
    }
  });
  const sold = L.filter((x) => firstIn && x[0] > firstIn);
  let salurS = 0;
  sold.forEach((x) => (salurS += x[2]));
  const hariJual = sold.length;
  const avg = hariJual ? salurS / hariJual : 0;
  const stok = L[L.length - 1]![3] as number;
  L.forEach((x) => (salur += x[2]));
  let lastIn: Day | null = null;
  for (let i = L.length - 1; i >= 0; i--)
    if (L[i]![1] > 0) {
      lastIn = L[i]!;
      break;
    }
  return {
    last,
    from,
    win: W,
    terima,
    kirim,
    kirimDari: firstIn,
    kirimSampai: d2,
    salur,
    jualDari: sold.length ? sold[0]![0] : '',
    jualSampai: sold.length ? sold[sold.length - 1]![0] : '',
    avg,
    stok,
    cukup: avg > 0 ? stok / avg : null,
    sell: terima ? salur / terima : 0,
    lastIn,
  };
}

/** getProfil_ (Trx.gs:1237) */
export async function getProfil(c: Ctx, id: string) {
  const D = await getDetail(c, id);
  const m = D.master || {};
  const s = await simelonAll(c);
  const sr = s.rows[id] || null;
  const cek = ((D.latest || {}) as Record<string, Obj>).cek || null;
  const foto = (D.files || []).filter((f) => /^image\//.test(f.mime) && f.form !== 'po').reverse();
  const X = await mapHarianOf(c, id);
  const A = X.d;
  const L = A.length ? A.filter((x) => x[0] >= ymdAdd(A[A.length - 1]![0], -MAPH_VIEW + 1)) : [];
  const BL = maphBulanan(A, X.b);
  let tot = 0;
  BL.forEach((b) => (tot += b[1] as number));
  return {
    id,
    m,
    sim: sr ? { qty: sr[0], h1: sr[1], h0: sr[2], hp1: sr[3], total: sr[4], ts: s.ts, tgl: s.tgl } : null,
    simTs: s.ts,
    simTgl: s.tgl,
    survey: cek
      ? {
          ts: cek._ts,
          hasil: m['Survey Hasil'] || cek.kesimpulan || '',
          catatan: cek.catatan || '',
          parsial: cek._parsial === true,
        }
      : null,
    foto: foto.map((f) => ({ fileId: f.fileId, ts: f.ts, field: f.field })),
    harian: L,
    bulanan: BL,
    totTerima: tot,
    ringkas: harianSummary(L, 0),
  };
}

/* ---------------- monitoring stok ---------------- */

/** stokCfg_ (Trx.gs:1589) */
export async function stokCfg(c: Ctx) {
  const n = async (k: string, d: number, lo: number, hi: number) => {
    const v = Number(await cfg(c, k, String(d)));
    return v >= lo && v <= hi ? v : d;
  };
  return {
    lead: await n('STOK_LEAD_HARI', 2, 0, 14),
    target: await n('STOK_TARGET_HARI', 7, 1, 60),
    kritisTbg: await n('STOK_KRITIS_TBG', 20, 0, 10000),
    kritisHari: await n('STOK_KRITIS_HARI', 2, 0, 30),
    waspadaHari: await n('STOK_WASPADA_HARI', 4, 0, 60),
    basi: await n('STOK_DATA_BASI_HARI', 2, 0, 30),
  };
}
/** setStokCfg_ (Trx.gs:1594) */
export async function setStokCfg(c: Ctx, o0: unknown, u: LUser) {
  const o = (o0 && typeof o0 === 'object' ? o0 : {}) as Obj;
  const chk = (v: unknown, lo: number, hi: number, nm: string) => {
    const x = Number(v);
    if (!(x >= lo && x <= hi)) fail(nm + ' harus ' + lo + '–' + hi + '.');
    return String(x);
  };
  const vals = [
    ['STOK_LEAD_HARI', chk(o.lead, 0, 14, 'Lead time'), 'Monitoring stok: batas kirim = perkiraan habis − N hari'],
    [
      'STOK_TARGET_HARI',
      chk(o.target, 1, 60, 'Target stok'),
      'Monitoring stok: usulan kirim = N hari × rata-rata jual − stok',
    ],
    [
      'STOK_KRITIS_TBG',
      chk(o.kritisTbg, 0, 10000, 'Batas kritis (tabung)'),
      'Monitoring stok: KRITIS bila stok < N tabung',
    ],
    [
      'STOK_KRITIS_HARI',
      chk(o.kritisHari, 0, 30, 'Batas kritis (hari)'),
      'Monitoring stok: KRITIS bila ketahanan ≤ N hari',
    ],
    [
      'STOK_WASPADA_HARI',
      chk(o.waspadaHari, 0, 60, 'Batas waspada (hari)'),
      'Monitoring stok: WASPADA bila ketahanan ≤ N hari',
    ],
    [
      'STOK_DATA_BASI_HARI',
      chk(o.basi, 0, 30, 'Batas data lama'),
      'Monitoring stok: CEK DATA bila data MAP terakhir lebih dari N hari',
    ],
  ] as const;
  await c.locked(async (t) => {
    for (const [k, v, ket] of vals) await cfgSet(t, k, v, ket);
    await audit(t, u.Email, u.Nama, 'ATUR MONITORING STOK', '', JSON.stringify(o));
  });
  c.memo.clear();
  return stokCfg(c);
}
/** stokAll_ (Trx.gs:1607) */
async function stokMonAll(c: Ctx) {
  const out: (string | number)[][] = [];
  (await readSheet(c.db, MAP_HARIAN, { headers: ['ID KDKMP', 'Data'] })).forEach((r) => {
    const id = str(r['ID KDKMP']).trim();
    const L = jsonArr<Day>(r.Data);
    if (!id || !L.length) return;
    const z = L[L.length - 1]!;
    const dari = ymdAdd(z[0], -6);
    let jual = 0;
    let nh = 0;
    let tt = '';
    let tq = 0;
    L.forEach((x) => {
      if (x[0] >= dari) {
        jual += Number(x[2]) || 0;
        nh++;
      }
    });
    for (let i = L.length - 1; i >= 0; i--)
      if (Number(L[i]![1]) > 0) {
        tt = L[i]![0];
        tq = Number(L[i]![1]);
        break;
      }
    out.push([id, z[0], Number(z[3]), nh ? Math.round((10 * jual) / nh) / 10 : 0, nh, tt, tq]);
  });
  return out;
}
async function stokTl(c: Ctx) {
  const o: Record<string, (string | number)[]> = {};
  (await readSheet(c.db, STOK_TL)).forEach((r) => {
    const id = str(r['ID KDKMP']).trim();
    if (id)
      o[id] = [
        tgl10(r['Tgl Reminder']),
        tgl10(r['Tgl Kirim']),
        Number(r['Qty Kirim']) || 0,
        str(r.Catatan),
        str(r.Oleh),
        str(r.Diperbarui),
      ];
  });
  return o;
}
/** getStokMon_ (Trx.gs:1629) */
export async function getStokMon(c: Ctx, u: LUser) {
  const by: Record<string, (string | number | null)[]> = {};
  (await currentIndex(c)).forEach((r) => (by[r[0] as string] = r));
  const rows: (string | number)[][] = [];
  for (const x of await stokMonAll(c)) {
    const r = by[x[0] as string];
    if (r && (await inScope(c, u, r[7] as string, r[8] as string, x[0] as string))) rows.push(x);
  }
  const tl = await stokTl(c);
  const t2: typeof tl = {};
  rows.forEach((x) => {
    if (tl[x[0] as string]) t2[x[0] as string] = tl[x[0] as string]!;
  });
  return { rows, tl: t2, cfg: await stokCfg(c), hariIni: now(c).substring(0, 10) };
}
/** setStokTl_ (Trx.gs:1636) */
export async function setStokTl(c: Ctx, u: LUser, id: string, o0: unknown) {
  const r = (await currentIndex(c)).find((x) => x[0] === id);
  if (!r || !(await inScope(c, u, r[7] as string, r[8] as string, id))) fail('KDKMP di luar cakupan akun Anda.');
  const o = (o0 && typeof o0 === 'object' ? o0 : {}) as Obj;
  const hari = now(c).substring(0, 10);
  const d = (v: unknown, nm: string) => {
    const s = str(v || '').substring(0, 10);
    if (s && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s > ymdAdd(hari, 30))) fail(nm + ' tidak valid.');
    return s;
  };
  const row = [
    id,
    d(o.reminder, 'Tanggal reminder'),
    d(o.kirim, 'Tanggal kirim'),
    Math.max(0, Math.round(Number(o.qty) || 0)),
    str(o.catatan || '')
      .trim()
      .substring(0, 500),
    u.Nama || u.Email,
    now(c),
  ] as const;
  await c.locked(async (t) => {
    const ex = (await readSheet(t.db, STOK_TL, { where: sql`kdkmp_id = ${id}`, limit: 1 }))[0];
    const v = {
      'ID KDKMP': id,
      'Tgl Reminder': row[1],
      'Tgl Kirim': row[2],
      'Qty Kirim': row[3],
      Catatan: row[4],
      Oleh: row[5],
      Diperbarui: row[6],
    };
    if (ex) await updateRow(t.db, STOK_TL, ex._row, v);
    else await appendRow(t.db, STOK_TL, v);
    await audit(t, u.Email, u.Nama, 'TINDAK LANJUT STOK', id, row.slice(1, 5).join(' | '));
  });
  return [row[1], row[2], row[3], row[4], row[5], row[6]];
}

/** setTargetGerai (api0_) */
export async function setTargetGerai(c: Ctx, v: unknown) {
  const tg = Math.round(Number(v));
  if (!(tg > 0 && tg < 100000)) fail('Target per gerai harus angka > 0');
  await c.locked((t) =>
    cfgSet(t, 'TARGET_TBG_GERAI', String(tg), 'Target qty tabung per gerai (laporan Evaluasi Gerai Penyaluran)'),
  );
  c.memo.clear();
  return tg;
}
