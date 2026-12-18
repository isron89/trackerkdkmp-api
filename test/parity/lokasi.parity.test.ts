import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyAvailable } from './index.js';
import { setupParity, strip, type Parity } from './harness.js';

const WHO = ['pusat', 'region', 'sam', 'sbm', 'agen', 'mgr'];

describe.skipIf(!legacyAvailable())('paritas modul lokasi (runtime .gs asli vs port)', () => {
  let P: Parity;
  beforeAll(async () => {
    P = await setupParity(60);
  }, 60_000);
  afterAll(async () => P?.close());

  const same = async (who: string, method: string, args: unknown[] = [], drop: string[] = []) => {
    const a = P.old(who, method, args);
    const b = await P.neu(who, method, args);
    expect({ who, method, r: strip(b, drop) }).toEqual({ who, method, r: strip(a, drop) });
    return { a, b };
  };

  it.each(WHO)('me / cacheKey / getBootstrap — %s', async (who) => {
    await same(who, 'me');
    await same(who, 'cacheKey');
    await same(who, 'getBootstrap', [], ['ver']);
  });

  it('getBootstrap dengan refVer sama → ref "same"', async () => {
    const a = P.old('sam', 'getBootstrap') as { v: { refVer: string } };
    await same('sam', 'getBootstrap', [a.v.refVer], ['ver']);
  });

  it.each(WHO)('getIndex — %s', async (who) => {
    const a = P.old(who, 'getIndex');
    const b = await P.neu(who, 'getIndex');
    expect(b.ok).toBe(a.ok);
    if (!a.ok || !b.ok) return expect(b).toEqual(a);
    const pa = (typeof a.v === 'string' ? JSON.parse(a.v) : a.v) as {
      base: unknown[][];
      delta: Record<string, unknown[]>;
    };
    // versi lama: base dari cache + delta perubahan sesudahnya → gabungkan dulu
    const base = pa.base.map((r) => pa.delta[r[0] as string] ?? r);
    const pb = b.v as { base: unknown[] };
    expect(pb.base).toEqual(base);
  });

  it('getDesa', async () => {
    const boot = P.old('pusat', 'getBootstrap') as { v: { wil: { kec: string[][] } } };
    for (const k of boot.v.wil.kec.slice(0, 3)) await same('pusat', 'getDesa', [k[0]]);
  });

  it.each(WHO)('getDetail (dalam & luar cakupan) — %s', async (who) => {
    for (const id of ['KDK00001', 'KDK00002', 'KDK00004', 'KDK00010', 'KDK00011', 'KDK00031', 'TIDAKADA'])
      await same(who, 'getDetail', [id]);
  });

  it('getFileView / getFilePreview', async () => {
    const ids = (P.L.sheet('Lampiran') ?? []).slice(1).map((r) => String(r[5]));
    expect(ids.length).toBeGreaterThan(0);
    for (const who of WHO)
      for (const id of [...ids, 'xxx']) {
        await same(who, 'getFilePreview', [id]);
        await same(who, 'getFileView', [id]);
      }
  });

  it('method tidak dikenal & batas Manager', async () => {
    await same('pusat', 'tidakAda');
    await same('mgr', 'getIndex');
  });
});
