import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyAvailable, PNG } from './index.js';
import { setupParity, type Parity } from './harness.js';
import { userCtx } from '../../src/modules/core/ctxFactory.js';
import { buildDeck } from '../../src/modules/report/report.service.js';
import { build } from '../../src/modules/report/pptx.js';
import { createRequire } from 'node:module';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import JSZip from 'jszip';

/** id objek slide berisi angka acak (oid) & waktu cetak → disamakan sebelum dibandingkan */
const normReq = (v: unknown) =>
  JSON.parse(
    JSON.stringify(v)
      .replace(/\b(s|r|t|tb|ln|o)_(\d+)_\d+\b/g, '$1_$2')
      .replace(/awal_pres\w*/g, 'awal')
      .replace(/\d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}/g, '<stamp>'),
  ) as unknown;

describe.skipIf(!legacyAvailable())('paritas laporan PPT (daftar request slide sama dengan Deck_ lama)', () => {
  let P: Parity;
  beforeAll(async () => {
    P = await setupParity(60);
    // data pendukung slide evaluasi SIMELON & tren MAP di kedua runtime
    const sim = [
      { 'ID KDKMP': 'KDK00002', 'Qty PO': 300, 'H-1': 10, 'H-0': 5, 'H+1': 2, 'Total Penyaluran': 120 },
      { 'ID KDKMP': 'KDK00020', 'Qty PO': 200, 'Total Penyaluran': 0 },
      { 'ID KDKMP': 'KDK00030', 'Qty PO': 0, 'Total Penyaluran': 0 },
    ];
    const d = (k: number) => new Date(Date.now() + 7 * 3600e3 - k * 864e5).toISOString().slice(0, 10);
    const maph = [1, 2, 3, 40, 70].flatMap((k) => [
      { 'ID KDKMP': 'KDK00002', Tanggal: d(k), Penerimaan: 30, Penyaluran: 5 + k, 'Stok Akhir': 20 },
      { 'ID KDKMP': 'KDK00030', Tanggal: d(k), Penerimaan: 0, Penyaluran: 3, 'Stok Akhir': 9 },
    ]);
    for (const [m, a] of [
      ['bulkSimelon', [sim, true, '2026-12-10']],
      ['bulkMapHarian', [maph, true]],
      ['uploadFile', ['KDK00002', 'foto_gerai', 'g.png', 'image/png', PNG]],
    ] as const) {
      P.old('pusat', m, [...a]);
      await P.neu('pusat', m, [...a]);
    }
    // index lama di-cache (CacheService) dan tidak selalu ikut berubah oleh unggahan SIMELON/MAP:
    // bangun ulang agar kedua runtime membaca keadaan data yang sama
    P.L.asOwner((c) => c.rebuildCache!());
  }, 60_000);
  afterAll(async () => P?.close());

  const cases: [string, Record<string, unknown>][] = [
    ['nasional', { scope: 'Nasional' }],
    ['SAM + tanpa tren', { scope: 'SAM Aceh', filter: { sam: 'SAM Aceh' }, tren: false }],
    [
      'kab + peta + evidence',
      {
        scope: 'Kab Bogor',
        filter: { kab: '32.01' },
        mapPng: PNG,
        evidence: true,
        evidenceDetail: true,
        profilIds: ['KDK00020'],
      },
    ],
    ['tahap & prioritas', { scope: 'x', filter: { stage: '1+', prio: 'p', q: 'desa' } }],
    [
      'profil satu lokasi',
      { scope: 'KDK00002', onlyProfil: true, profilIds: ['KDK00002'], evidence: true, profilHari: 30 },
    ],
  ];

  it.each(cases)('%s', async (_n, opts) => {
    const r0 = P.old('pusat', 'generateReport', [opts]);
    expect(r0.ok).toBe(true);
    const old = P.L.bridge.pptx.at(-1)!;
    const c = await userCtx(P.deps, 'pusat@kdkmp.test');
    const { deck } = await buildDeck(c, {
      ...opts,
      filter: { ...((opts.filter as object) ?? {}) },
      petugas: 'Admin Pusat',
    });
    expect(normReq(deck.req)).toEqual(normReq(old.reqs));
    expect(normReq(deck.images)).toEqual(normReq(old.images));
    expect(deck.photos.length).toBe(old.replace.length);
    // jalur RPC lengkap menghasilkan .pptx (zip) yang tersimpan
    const r1 = (await P.neu('pusat', 'generateReport', [opts])) as {
      ok: boolean;
      v: { b64: string; name: string; fileUrl: string };
    };
    expect(r1.ok).toBe(true);
    expect(Buffer.from(r1.v.b64, 'base64').subarray(0, 2).toString()).toBe('PK');
    expect(r1.v.name).toMatch(/\.pptx$/);
  });

  it('cakupan per peran & agen ditolak', async () => {
    for (const who of ['agen']) {
      const x = P.old(who, 'generateReport', [{}]);
      const y = await P.neu(who, 'generateReport', [{}]);
      expect(y).toEqual(x);
    }
    for (const who of ['region', 'sam', 'sbm']) {
      expect(P.old(who, 'generateReport', [{ scope: who }]).ok).toBe(true);
      const old = P.L.bridge.pptx.at(-1)!;
      const y = (await P.neu(who, 'generateReport', [{ scope: who }])) as { ok: boolean };
      expect(y.ok).toBe(true);
      // ringkasan (slide 2) memuat angka lingkup yang sama
      const c = await userCtx(P.deps, who + '@kdkmp.test');
      const f: Record<string, unknown> = {};
      if (who === 'region') f.reg = c.u.Cakupan;
      if (who === 'sam') f.sam = c.u.Cakupan;
      if (who === 'sbm') {
        f.sbm = '';
        f.sbmIn = [
          c.u.Cakupan,
          ...c.u['Pjs SBM']
            .split(/[;,]/)
            .map((s) => s.trim())
            .filter(Boolean),
        ];
      }
      const { deck } = await buildDeck(c, { scope: who, filter: f, petugas: c.u.Nama });
      expect(normReq(deck.req)).toEqual(normReq(old.reqs));
    }
  });

  it('pptx.ts = lib/pptx.js lama (isi XML slide sama)', async () => {
    // salin lib/pptx.js lama ke dalam repo agar require('pptxgenjs') memakai versi yang sama
    const tmp = path.resolve('node_modules/.cache/pptx-lama.cjs');
    mkdirSync(path.dirname(tmp), { recursive: true });
    copyFileSync(path.join(process.env.LEGACY_APP_DIR!, 'lib/pptx.js'), tmp);
    const lama = createRequire(import.meta.url)(tmp) as { build(p: unknown): Promise<string> };
    const c = await userCtx(P.deps, 'pusat@kdkmp.test');
    const { deck } = await buildDeck(c, { scope: 'Nasional', mapPng: PNG, evidence: true, profilIds: ['KDK00002'] });
    const inp = { title: 'uji', reqs: deck.req, images: deck.images, replace: [] };
    const slides = async (b64: string) => {
      const z = await JSZip.loadAsync(Buffer.from(b64, 'base64'));
      const names = Object.keys(z.files)
        .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort();
      return Promise.all(names.map((n) => z.file(n)!.async('string')));
    };
    const a = await slides(await build(inp));
    const b = await slides(await lama.build(inp));
    expect(a.length).toBeGreaterThan(10);
    expect(a).toEqual(b);
  });
});
