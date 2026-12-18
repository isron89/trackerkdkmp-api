/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
/**
 * Laporan PPT (generateReport_, buildReport_, scheduledReport — Code.gs:862–1160, Trx.gs:338–445, 884–905, 1399–1580).
 * Data lingkup dihitung dari index (sama dengan kode lama), slide disusun DeckBase (deck.ts),
 * lalu .pptx dibuat langsung (pptx.ts) dan disimpan di penyimpanan file (folder "Tracker KDKMP - Laporan PPT").
 */
import { sql } from 'kysely';
import { readSheet } from '../../legacy/book.js';
import { fmtDate, str } from '../../legacy/gas.js';
import { MAP_HARIAN, MAP_REKAP_BULANAN } from '../../legacy/sheets.js';
import { FORMS_DATA } from '../../domain/legacy/forms.data.js';
import { audit, cfg, simelonAll, trxAktif, trxRead, trxStage } from '../core/data.js';
import { now, type Ctx } from '../core/ctx.js';
import { currentIndex, lpgOn, stageOf, type IdxRow } from '../lokasi/index.service.js';
import { wilJson } from '../lokasi/lokasi.service.js';
import { getProfil, maphBulanan, rebuildMapRekap } from '../map/map.service.js';
import { allFields } from '../forms/forms.service.js';
import { DeckBase, profStatus_, SAM_ORDER_, sampleEvidence_ } from './deck.js';
import { build } from './pptx.js';

type R = IdxRow & any[];
type K = Record<string, any>;
export const PPT_FOLDER = 'Tracker KDKMP - Laporan PPT';
const MAPH_VIEW = 30;
const LEVEL_LABEL: Record<string, string> = {
  reg: 'Regional',
  sam: 'SAM',
  sbm: 'SBM',
  prov: 'Provinsi',
  kab: 'Kabupaten/Kota',
  kec: 'Kecamatan',
  desa: 'Desa/Kelurahan',
};

/* ------------------------- filter & KPI ------------------------- */
const FLAGS: Record<string, (r: R) => boolean> = {
  anomGerai: (r) => !(r[9] > 0) && r[10] === 1,
  anomOutlet: (r) => lpgOn(r) && !(r[9] > 0 && r[10] === 1),
  tidak: (r) => r[9] === 4,
  bersyarat: (r) => r[9] === 3,
  verif: (r) => r[14] === 2,
  coord: (r) => r[18] === 1 || r[18] === 2,
  agen: (r) => r[19] === 1,
  ddmsBelum: (r) => stageOf(r) === 3 && r[21] !== 2,
};

/** applyFilter_ (Code.gs:1039) */
export function applyFilter(rows: R[], f: K): R[] {
  const q = f.q ? str(f.q).toLowerCase() : '';
  return rows.filter((r) => {
    const k = str(r[2] || '');
    if (f.reg && r[6] !== f.reg) return false;
    if (f.sam && r[7] !== f.sam) return false;
    if (f.sbm && r[8] !== f.sbm) return false;
    if (f.sbmIn && f.sbmIn.length && f.sbmIn.indexOf(r[8]) < 0) return false;
    if (f.prov && k.substring(0, 2) !== f.prov) return false;
    if (f.kab && k.substring(0, 5) !== f.kab) return false;
    if (f.kec && k.substring(0, 8) !== f.kec) return false;
    if (f.desa && k !== f.desa) return false;
    if (
      f.prio !== undefined &&
      f.prio !== '' &&
      f.prio !== null &&
      (String(f.prio) === 'p' ? !(r[23] > 0) : String(r[23] || 0) !== String(f.prio))
    )
      return false;
    if (f.stage !== undefined && f.stage !== '' && f.stage !== null) {
      const st = stageOf(r);
      const sv = String(f.stage);
      if (sv.slice(-1) === '+' ? st < parseInt(sv, 10) : st !== Number(sv)) return false;
    }
    if (f.flag && FLAGS[f.flag] && !FLAGS[f.flag]!(r)) return false;
    if (q && (r[1] + ' ' + r[0] + ' ' + r[3]).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
}

/** kpi_ (Code.gs:1062) */
export function kpi(rows: R[]): K {
  const K: K = {
    total: rows.length, survey: 0, agenSurvey: 0, layak: 0, bersyarat: 0, tidak: 0, ops: 0, agenOps: 0, siap: 0, olops: 0,
    stages: [0, 0, 0, 0], geraiBelum: 0, geraiBelumCek: 0, anomGerai: 0, anomOutlet: 0, olopsG: 0, olopsNG: 0,
  }; // prettier-ignore
  rows.forEach((r) => {
    const S = r[9] > 0;
    const G = r[10] === 1;
    const O = lpgOn(r);
    if (S) {
      K.survey++;
      if (r[11] >= 1) K.agenSurvey++;
    }
    if (r[9] === 2) K.layak++;
    if (r[9] === 3) K.bersyarat++;
    if (r[9] === 4) K.tidak++;
    if (S && G) {
      K.ops++;
      if (r[11] >= 1) K.agenOps++;
      if (r[12] >= 2) K.siap++;
      if (O) K.olopsG++;
    }
    if (S && !G) {
      if (r[10] >= 2) K.geraiBelum++;
      else K.geraiBelumCek++;
    }
    if (!S && G) K.anomGerai++;
    if (O) K.olops++;
    if (O && !(S && G)) {
      K.anomOutlet++;
      K.olopsNG++;
    }
    K.stages[stageOf(r)]++;
  });
  K.tgtOl = K.ops + K.olopsNG;
  return K;
}

/** group_ (Code.gs:1082) */
export function group(rows: R[], keyFn: (r: R) => any, nameFn?: (k: string) => string): K[] {
  const g: Record<string, R[]> = {};
  rows.forEach((r) => {
    const k = keyFn(r) || '(tanpa data)';
    (g[k] ??= []).push(r);
  });
  return Object.keys(g).map((k) => {
    const K = kpi(g[k]!);
    let lat = 0;
    let lng = 0;
    let n = 0;
    g[k]!.forEach((r) => {
      if (r[4] !== null && r[5] !== null) {
        lat += r[4];
        lng += r[5];
        n++;
      }
    });
    K.name = nameFn ? nameFn(k) : k;
    K.key = k;
    K.lat = n ? lat / n : null;
    K.lng = n ? lng / n : null;
    K.pSurvey = K.total ? K.survey / K.total : 0;
    K.pOps = K.survey ? K.ops / K.survey : 0;
    K.pOutlet = K.tgtOl ? K.olops / K.tgtOl : 0;
    return K;
  });
}

/** groupGeo_ (Code.gs:1101) */
export async function groupGeo(c: Ctx, rows: R[], level: string): Promise<K[]> {
  const len = ({ prov: 2, kab: 5, kec: 8, desa: 13 } as Record<string, number>)[level]!;
  const names: Record<string, string> = {};
  const w = await wilJson(c);
  w.prov.forEach((r) => (names[r[0]!] = r[1]!));
  w.kab.forEach((r) => (names[r[0]!] = r[2]!));
  w.kec.forEach((r) => (names[r[0]!] = r[2]!));
  return group(
    rows,
    (r) => (r[2] ? str(r[2]).substring(0, len) : ''),
    (k) => (level === 'desa' ? (rows.filter((r) => r[2] === k)[0] ?? [])[3] || k : names[k] || k),
  );
}

const SHORT: Record<string, string> = {
  akses_truk: 'Akses truk LPG', perkerasan: 'Perkerasan jalan memadai', bebas_banjir: 'Bebas rawan banjir',
  padat_penduduk: 'Lingkungan padat penduduk', jarak_pangkalan: 'Jarak > 100 m dari pangkalan',
  dok_rekomendasi: 'Surat rekomendasi Camat/Kades', dok_nib: 'NIB KBLI 47772', dok_ktp: 'KTP penanggung jawab',
  dok_rekening: 'Rekening bank persepsi', sarana_gadget: 'Perangkat & internet (MAP)', sarana_apar: 'APAR',
  sarana_timbangan: 'Timbangan digital', mampu_map: 'Mampu operasikan MAP',
}; // prettier-ignore

/** logStats_ (Code.gs:1113): jawaban pengecekan terakhir (bukan simpan-agen-saja) per KDKMP */
export async function logStats(c: Ctx, ids: Record<string, 1>) {
  const out: K = {
    survey: { n: 0, items: [], tindak: [], hasil: {} },
    kendala: [],
    outlet: { n: 0, items: [], status: {} },
  };
  const q = await sql<{
    id: string;
    j: string | null;
    kolom: Record<string, string> | null;
  }>`SELECT kdkmp_id AS id, json::text AS j, kolom FROM log_pengecekan ORDER BY id`.execute(c.db);
  if (!q.rows.length) return out;
  const last: Record<string, Record<string, string>> = {};
  for (const r of q.rows) if (ids[r.id] && (r.j ?? '').indexOf('"_parsial":true') < 0) last[r.id] = r.kolom ?? {};
  const L = Object.values(last);
  const F = allFields(FORMS_DATA.FORMS.cek!);
  const get = (k: string) => F.find((f) => f.key === k);
  const has = (r: Record<string, string>, k: string, o: string) =>
    str(r[k] || '')
      .split('; ')
      .indexOf(o) >= 0;
  out.survey.n = L.length;
  F.forEach((f) => {
    if (f.type !== 'yesno') return;
    let ok = 0;
    let t = 0;
    L.forEach((r) => {
      const x = r[f.key];
      if (x) {
        t++;
        if (x === 'Ya') ok++;
      }
    });
    out.survey.items.push({ label: SHORT[f.key] || f.label, ok, total: t });
  });
  (get('dokumen')?.options ?? []).forEach((o) => {
    let n = 0;
    L.forEach((r) => has(r, 'dokumen', o) && n++);
    out.survey.items.push({ label: o, ok: n, total: L.length });
  });
  const tl: Record<string, number> = {};
  const kd: Record<string, number> = {};
  L.forEach((r) => {
    str(r.tindak_lanjut || '')
      .split('; ')
      .forEach((x) => x && (tl[x] = (tl[x] ?? 0) + 1));
    const h = r.kesimpulan || '-';
    out.survey.hasil[h] = (out.survey.hasil[h] || 0) + 1;
    str(r.kendala || '')
      .split('; ')
      .forEach((x) => x && (kd[x] = (kd[x] ?? 0) + 1));
  });
  const top = (o: Record<string, number>) =>
    Object.keys(o)
      .map((k) => ({ label: k, n: o[k]! }))
      .sort((a, b) => b.n - a.n);
  out.survey.tindak = top(tl);
  out.kendala = top(kd);
  const LO = L.filter((r) => r.status_gerai === 'Operasional');
  out.outlet.n = LO.length;
  (get('cek_outlet')?.options ?? []).forEach((o) => {
    let n = 0;
    LO.forEach((r) => has(r, 'cek_outlet', o) && n++);
    out.outlet.items.push({ label: o, ok: n, total: LO.length });
  });
  LO.forEach((r) => {
    const s = r.status_outlet || '-';
    out.outlet.status[s] = (out.outlet.status[s] || 0) + 1;
  });
  return out;
}

/* ------------------------- transaksi ------------------------- */
/** trxStats_ (Trx.gs:338) */
export async function trxStats(c: Ctx, ids: Record<string, 1>, top: number, s3: Record<string, 1>) {
  const rows = (await trxRead(c)).filter((o) => ids[o['ID KDKMP']] && trxAktif(o));
  const S: K = {
    n: rows.length,
    kdkmp: {},
    qtyPO: 0,
    qtyKirim: 0,
    nilaiPO: 0,
    tagih: 0,
    bayar: 0,
    st: [0, 0, 0, 0, 0],
    age: [0, 0, 0],
    agen: {},
  };
  const today = new Date(now(c).substring(0, 10)).getTime();
  rows.forEach((o) => {
    const st = Number(o['Tahap']) || trxStage(o);
    S.st[st]++;
    S.kdkmp[o['ID KDKMP']] = 1;
    S.qtyPO += Number(o['Qty PO']) || 0;
    S.qtyKirim += Number(o['Qty Kirim']) || 0;
    S.nilaiPO += Number(o['Nilai PO']) || 0;
    S.tagih += Number(o['Nilai Tagihan']) || 0;
    S.bayar += Number(o['Nilai Bayar']) || 0;
    const a = (S.agen[o['Agen Nama']] ??= { nama: o['Agen Nama'], po: 0, tagih: 0, bayar: 0 });
    a.po++;
    a.tagih += Number(o['Nilai Tagihan']) || 0;
    a.bayar += Number(o['Nilai Bayar']) || 0;
    if (st === 3 && o['Tgl Tagih']) {
      const d = Math.floor((today - new Date(o['Tgl Tagih']).getTime()) / 864e5);
      S.age[d <= top ? 0 : d <= 30 ? 1 : 2]++;
    }
  });
  S.nKdkmp = Object.keys(S.kdkmp).length;
  S.nOps = Object.keys(S.kdkmp).filter((k) => s3[k]).length;
  S.agenList = Object.keys(S.agen)
    .map((k) => {
      const a = S.agen[k];
      a.out = a.tagih - a.bayar;
      return a;
    })
    .sort((a, b) => b.out - a.out);
  return S;
}

/** trxPerId_ (Trx.gs:395): status PO per KDKMP */
export async function trxPerId(c: Ctx, top: number) {
  const today = new Date(now(c).substring(0, 10)).getTime();
  const M: Record<string, K> = {};
  (await trxRead(c)).forEach((o) => {
    if (!trxAktif(o)) return;
    const id = o['ID KDKMP'];
    const t = Number(o['Tahap']) || trxStage(o);
    const m = (M[id] ??= { n: 0, qty: 0, kirim: 0, tagih: 0, bayar: 0, due: 0, minT: 9 });
    m.n++;
    m.qty += Number(o['Qty PO']) || 0;
    m.kirim += Number(o['Qty Kirim']) || 0;
    m.tagih += Number(o['Nilai Tagihan']) || 0;
    m.bayar += Number(o['Nilai Bayar']) || 0;
    if (t === 3 && o['Tgl Tagih'] && Math.floor((today - new Date(o['Tgl Tagih']).getTime()) / 864e5) > top) m.due++;
    if (t < 4) m.minT = Math.min(m.minT, t);
  });
  Object.values(M).forEach((m) => (m.st = m.due ? 4 : m.minT === 9 ? 5 : m.minT));
  return M;
}

/** evalOutlet_ (Trx.gs:884) */
export function evalOutlet(rows: R[], sim: Record<string, number[]>, T: number) {
  const mk = () => ({ n: 0, po: 0, kirim: 0, h1: 0, h0: 0, hp1: 0, mtd: 0 });
  const add = (x: K, s: number[] | undefined) => {
    x.n++;
    if (s && s[0]! > 0) {
      x.po++;
      if (s[4]! > 0) x.kirim++;
    }
    if (s) {
      x.h1 += s[1];
      x.h0 += s[2];
      x.hp1 += s[3];
      x.mtd += s[4];
    }
  };
  const G: Record<string, K> = {};
  const tot: K = { n: 0, op: mk(), bo: mk() };
  rows.forEach((r) => {
    const reg = r[6] || '(tanpa regional)';
    const sam = r[7] || '(tanpa SAM)';
    const g = (G[reg + '|' + sam] ??= { reg, sam, n: 0, op: mk(), bo: mk() });
    const s = sim[r[0]];
    const op = r[10] === 1;
    g.n++;
    tot.n++;
    add(op ? g.op : g.bo, s);
    add(op ? tot.op : tot.bo, s);
  });
  const Rg: Record<string, K[]> = {};
  Object.values(G).forEach((g) => (Rg[g.reg] ??= []).push(g));
  const so = (a: K) => {
    const i = SAM_ORDER_.indexOf(a.sam);
    return i < 0 ? 99 : i;
  };
  const regs = Object.keys(Rg)
    .sort()
    .map((reg) => {
      const sams = Rg[reg]!.sort((a, b) => so(a) - so(b) || (a.sam < b.sam ? -1 : 1));
      const t: K = { reg, sam: 'Total ' + reg, n: 0, op: mk(), bo: mk() };
      sams.forEach((g) => {
        t.n += g.n;
        ['op', 'bo'].forEach((cc) => Object.keys(t[cc]).forEach((f) => (t[cc][f] += g[cc][f])));
      });
      return { reg, sams, total: t };
    });
  return { T, regs, total: tot };
}

/** mapTrenFor_ (Trx.gs:1399): tren bulanan sesuai baris terfilter */
export async function mapTrenFor(c: Ctx, rows: R[], f: K) {
  const orgOnly = Object.keys(f).every((k) => {
    const v = f[k];
    return (
      ['reg', 'sam', 'sbm', 'sbmIn'].includes(k) ||
      v === '' ||
      v === null ||
      v === undefined ||
      (Array.isArray(v) && !v.length)
    );
  });
  const agg: Record<string, number[] | any[]> = {};
  if (orgOnly) {
    const sb: Record<string, 1> = {};
    rows.forEach((r) => (sb[r[8] || '(tanpa SBM)'] = 1));
    const full = !Object.keys(f).some((k) => {
      const v = f[k];
      return v && (!Array.isArray(v) || v.length);
    });
    let rek = await readSheet(c.db, MAP_REKAP_BULANAN);
    if (!rek.length) {
      const ada = await sql<{ n: number }>`SELECT count(*)::int AS n FROM map_harian`.execute(c.db);
      if (!ada.rows[0]?.n) return [];
      await c.locked((t) => rebuildMapRekap(t));
      rek = await readSheet(c.db, MAP_REKAP_BULANAN);
    }
    rek.forEach((r) => {
      const ym = str(r.Bulan);
      if (!full && !sb[str(r.SBM)]) return;
      const m = (agg[ym] ??= [ym, 0, 0, 0, 0, 0]);
      m[1] += Number(r.Penerimaan) || 0;
      m[2] += Number(r.Penyaluran) || 0;
      m[3] += Number(r['Stok Akhir']) || 0;
      m[5] += Number(r.Lokasi) || 0;
    });
  } else {
    const ids: Record<string, 1> = {};
    rows.forEach((r) => (ids[r[0]] = 1));
    const js = (s: unknown) => {
      try {
        const v = JSON.parse(str(s) || '[]') as unknown;
        return Array.isArray(v) ? v : [];
      } catch {
        return [];
      }
    };
    (await readSheet(c.db, MAP_HARIAN)).forEach((r) => {
      if (!ids[str(r['ID KDKMP']).trim()]) return;
      maphBulanan(js(r.Data), js(r.Bulanan)).forEach((x: any[]) => {
        const m = (agg[x[0]] ??= [x[0], 0, 0, 0, 0, 0]);
        m[1] += x[1];
        m[2] += x[2];
        m[3] += x[3];
        m[5]++;
      });
    });
  }
  return Object.keys(agg)
    .sort()
    .map((k) => agg[k]);
}

/* ------------------------- evidence & profil ------------------------- */
async function prof(c: Ctx, r: R) {
  const p: K = await getProfil(c, str(r[0]));
  p.op = r[10];
  p.poIdx = r[24];
  return p;
}
async function simTgl(c: Ctx) {
  const s = await simelonAll(c);
  return s.tgl || str(s.ts || now(c)).substring(0, 10);
}

/** reportEvidence_ (Trx.gs:1546) */
async function reportEvidence(c: Ctx, deck: DeckBase, rows: R[], scope: string, opts: K) {
  const byId: Record<string, R> = {};
  rows.forEach((r) => (byId[r[0]] = r));
  const tgl = await simTgl(c);
  if (opts.evidence) {
    let pick: R[] = (opts.evidenceIds || []).map((id: unknown) => byId[str(id).trim()]).filter(Boolean);
    if (!pick.length) {
      const pr = rows.filter((r) => r[23] > 0);
      pick = sampleEvidence_(pr.length ? pr : rows);
    }
    pick = pick.slice(0, 42);
    const P: K[] = [];
    for (const r of pick) P.push(await prof(c, r));
    if (P.length) {
      deck.evidenceGrid(
        scope,
        P.map((p, i) => {
          const r = pick[i]!;
          return {
            reg: r[6] || '-',
            sam: r[7] || '-',
            sbm: r[8] || '',
            nama: p.m['Nama Koperasi'] || r[0],
            foto: p.foto[0] && p.foto[0].fileId,
            st: profStatus_(p),
          };
        }),
        tgl,
        'EVIDENCE GERAI ' + (P.every((p) => profStatus_(p).op !== 1) ? 'BELUM OPERASIONAL' : 'SAMPEL'),
      );
      if (opts.evidenceDetail) P.slice(0, 20).forEach((p) => deck.evidenceSlide(p, scope, tgl));
    }
  }
  const ps = (opts.profilIds || [])
    .map((id: unknown) => byId[str(id).trim()])
    .filter(Boolean)
    .slice(0, 20) as R[];
  for (const r of ps) deck.profilSlide(await prof(c, r), Math.min(Number(opts.profilHari) || 18, MAPH_VIEW));
}

/** reportProfilOnly_ (Trx.gs:1568) */
async function reportProfilOnly(c: Ctx, deck: DeckBase, rows: R[], scope: string, opts: K) {
  const byId: Record<string, R> = {};
  rows.forEach((r) => (byId[r[0]] = r));
  const tgl = await simTgl(c);
  let n = 0;
  for (const id of (opts.profilIds || []).slice(0, 20)) {
    const r = byId[str(id).trim()];
    if (!r) continue;
    const p = await prof(c, r);
    n++;
    if (opts.evidence) deck.evidenceSlide(p, [r[6], r[7]].filter(Boolean).join(' · ') || scope, tgl);
    deck.profilSlide(p, Math.min(Number(opts.profilHari) || 18, MAPH_VIEW));
  }
  if (!n) throw new Error('Lokasi tidak ditemukan dalam cakupan akun Anda.');
}

/* ------------------------- penyusun laporan ------------------------- */
export interface BuiltDeck {
  deck: DeckBase;
  fname: string;
}

/** buildReport_ (Code.gs:902) tanpa ekspor: mengembalikan deck berisi request slide */
export async function buildDeck(c: Ctx, opts: K, rand?: () => number): Promise<BuiltDeck> {
  const f: K = opts.filter || {};
  const rows = applyFilter((await currentIndex(c)) as R[], f);
  const scope = str(opts.scope || 'Nasional');
  const d = c.clock.now();
  const stamp = fmtDate(d, 'dd MMM yyyy HH:mm');
  const fname =
    (await cfg(c, 'PPT_PREFIX', 'Progres KDKMP')) +
    ' - ' +
    scope.replace(/[\\/:*?"<>|]/g, '-') +
    ' - ' +
    fmtDate(d, 'yyyyMMdd_HHmm');
  const deck = new DeckBase(fname, rand);
  deck.nowStr = now(c);
  const K = kpi(rows);
  const sub = scope + ' • data per ' + stamp + ' WIB';
  if (opts.onlyProfil) {
    await reportProfilOnly(c, deck, rows, scope, opts);
    deck.flush();
    return { deck, fname };
  }
  deck.cover(
    'Progres Pengecekan Lokasi KDKMP',
    'Survey lokasi → Gerai operasional → Gerai sudah penyaluran LPG',
    sub,
    K.total,
  );
  deck.summary(K, sub);
  try {
    const simA = await simelonAll(c);
    if (Object.keys(simA.rows).length) {
      const pr = rows.filter((r) => r[23] > 0);
      deck.evalSlide(
        scope,
        evalOutlet(
          pr.length ? pr : rows,
          simA.rows as Record<string, number[]>,
          Number(opts.tgtGerai) || Number(await cfg(c, 'TARGET_TBG_GERAI', '300')) || 300,
        ),
        simA.tgl || simA.ts,
      );
    }
  } catch (e) {
    c.log.warn({ err: (e as Error).message }, 'evalSlide');
  }
  if (opts.tren !== false) {
    try {
      deck.trenSlide(scope, await mapTrenFor(c, rows, f));
    } catch (e) {
      c.log.warn({ err: (e as Error).message }, 'trenSlide');
    }
  }
  if (opts.evidence || (opts.profilIds && opts.profilIds.length)) {
    try {
      await reportEvidence(c, deck, rows, scope, opts);
    } catch (e) {
      c.log.warn({ err: (e as Error).message }, 'evidence');
    }
  }
  const mapSlide = opts.mapPng ? deck.imageSlide('Peta Sebaran Progres', sub) : null;
  const geoKey = f.kec ? 'desa' : f.kab ? 'kec' : f.prov ? 'kab' : 'prov';
  deck.bubbleMap('Sebaran Capaian Survey per ' + LEVEL_LABEL[geoKey], sub, await groupGeo(c, rows, geoKey));
  const orgKey = f.sbm ? null : f.sbmIn && f.sbmIn.length > 1 ? 'sbm' : f.sam ? 'sbm' : f.reg ? 'sam' : 'reg';
  if (orgKey) {
    const g = group(rows, (r) => (orgKey === 'reg' ? r[6] : orgKey === 'sam' ? r[7] : r[8]));
    if (orgKey === 'reg') g.sort((a, b) => (a.name < b.name ? -1 : 1));
    deck.tables('Progres per ' + LEVEL_LABEL[orgKey], sub, g, 14, orgKey === 'sbm' ? 4 : 3);
    if (orgKey === 'reg')
      deck.tables(
        'Progres per SAM',
        sub,
        group(rows, (r) => r[7]),
        14,
        3,
      );
    if (orgKey !== 'sbm') {
      const gb = group(rows, (r) => r[8]);
      gb.sort((a, b) => a.pSurvey - b.pSurvey || b.total - a.total);
      deck.tables('SBM dengan Capaian Survey Terendah', sub, gb.slice(0, 14), 14, 1, true);
    }
  }
  const gg = await groupGeo(c, rows, geoKey);
  gg.sort((a, b) => b.total - a.total);
  deck.tables('Progres per ' + LEVEL_LABEL[geoKey], sub, gg, 14, 3);
  const ids: Record<string, 1> = {};
  rows.forEach((r) => (ids[r[0]] = 1));
  const LS = await logStats(c, ids);
  deck.surveyInsight(sub, LS.survey);
  deck.readiness(sub, K, LS);
  const s3: Record<string, 1> = {};
  rows.forEach((r) => stageOf(r) === 3 && (s3[r[0]] = 1));
  const top = Number(await cfg(c, 'TOP_HARI', '14')) || 14;
  const TS = await trxStats(c, ids, top, s3);
  if (TS.n) {
    deck.trxSlide(sub, TS, K, top);
    deck.trxPer = await trxPerId(c, top);
    const pk = orgKey === 'reg' ? 'sam' : orgKey || geoKey;
    if (orgKey)
      deck.trxGroupSlide(
        'Sebaran PO per ' + LEVEL_LABEL[pk],
        sub,
        rows,
        (r: R) => (pk === 'sam' ? r[7] : r[8]), // pk tidak pernah 'reg' (kode lama: cabang mati)
        (k: string) => k,
        top,
      );
    else {
      const len = ({ prov: 2, kab: 5, kec: 8, desa: 13 } as Record<string, number>)[pk]!;
      const pNames: Record<string, string> = {};
      (await groupGeo(c, rows, pk)).forEach((g) => (pNames[g.key] = g.name));
      deck.trxGroupSlide(
        'Sebaran PO per ' + LEVEL_LABEL[pk],
        sub,
        rows,
        (r: R) => (r[2] ? str(r[2]).substring(0, len) : ''),
        (k: string) => pNames[k] || k,
        top,
      );
    }
  }
  deck.closing(sub);
  deck.flush();
  if (mapSlide) deck.insertImage(mapSlide, str(opts.mapPng));
  return { deck, fname };
}

/** fillPhotos + exportDeck_: gambar foto lapangan, buat .pptx, simpan di folder laporan */
export async function exportDeck(c: Ctx, b: BuiltDeck) {
  const replace: { id: string; b64: string; mime: string; crop: boolean }[] = [];
  for (const p of b.deck.photos) {
    try {
      const meta = await c.files.meta(c.db, p.fileId);
      const buf = meta && !meta.trashed ? await c.files.blobs.get(p.fileId) : null;
      if (buf) replace.push({ id: p.id, b64: buf.toString('base64'), mime: meta!.mime || 'image/jpeg', crop: true });
    } catch (e) {
      c.log.warn({ err: (e as Error).message }, 'foto laporan');
    }
  }
  const b64 = await build({ title: b.fname, reqs: b.deck.req, images: b.deck.images, replace });
  const folder = await c.files.rootFolder(c.db, 'PPT_FOLDER_ID', PPT_FOLDER);
  const meta = await c.files.create(
    c.db,
    folder,
    b.fname + '.pptx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    Buffer.from(b64, 'base64'),
    c.clock.now(),
  );
  const url = c.files.url(meta.id);
  // Google Slides tidak ada lagi: kedua tautan menuju file .pptx yang tersimpan (lihat docs/MIGRASI_DATA.md, D-08)
  return { name: b.fname + '.pptx', b64, slidesUrl: url, fileUrl: url };
}

/** generateReport_ (Code.gs:867) — opts sudah dibatasi cakupan oleh method RPC */
export async function generateReport(c: Ctx, opts: K) {
  const res = await exportDeck(c, await buildDeck(c, opts));
  await audit(c, c.u.Email, str(opts.petugas || ''), 'GENERATE PPT', '', str(opts.scope || 'Nasional'));
  return res;
}

/** scheduledReport (Code.gs:887): job mingguan Senin 07.00 WIB, dikirim ke Config EMAIL_LAPORAN */
export async function scheduledReport(c: Ctx) {
  const r = await exportDeck(c, await buildDeck(c, { scope: 'Nasional', keepB64: true }));
  const to = (await cfg(c, 'EMAIL_LAPORAN', '')).trim();
  if (to) {
    // lampiran tidak dibawa lewat outbox (tabel email); email berisi tautan unduh bertanda tangan
    await c.outbox.enqueueAndTrySend(
      'laporan',
      to,
      r.name.replace('.pptx', ''),
      'Terlampir laporan progres pengecekan lokasi KDKMP.<br>Unduh PPTX: <a href="' +
        r.fileUrl +
        '">' +
        r.name +
        '</a>',
      'Tracker KDKMP',
    );
  }
  return { name: r.name, email: !!to };
}
