/** Akses tipe-aman ke harness .cjs (runtime .gs asli) dari tes TypeScript. */
import { createRequire } from 'node:module';
import type { LegacyDump } from '../../src/etl/source.js';

const require = createRequire(import.meta.url);

export interface Legacy {
  ctx: Record<string, (...a: unknown[]) => unknown> & Record<string, unknown>;
  G: { runAs<T>(email: string, fn: () => T): T; ctx: Record<string, (...a: unknown[]) => unknown> };
  api(token: string, method: string, args?: unknown[]): unknown;
  login(email: string): string;
  asOwner<T>(fn: (ctx: Record<string, (...a: unknown[]) => unknown>) => T): T;
  sheet(name: string): unknown[][] | null;
  dump(): LegacyDump;
  bridge: {
    blobs: Map<string, string>;
    pptx: { title: string; reqs: unknown[]; images: unknown[]; replace: unknown[] }[];
  };
}

const h = require('./legacy.cjs') as { createLegacy(o: unknown): Legacy; legacyDir(): string | null };
const fx = require('./fixture.cjs') as {
  buildFixture(o?: { n?: number; seed?: number }): { data: unknown; props: Record<string, string> };
};
const sc = require('./scenario.cjs') as {
  runScenario(L: Legacy): { log: [string, string][]; T: Record<string, string> };
  PNG: string;
};

if (!process.env.LEGACY_APP_DIR) {
  // acuan paritas: kode lama versi 2026-12-08.2 (folder source/), lalu tracker-kdkmp-gcp/app (07.7) sebagai cadangan
  const SRC = 'source/services_tracker-kdkmp_1796972012.326367-d0b4b01229854626a2c7ba1b0698599a';
  for (const d of [
    '../' + SRC,
    '/mnt/user-data/uploads/KDKMP/' + SRC,
    '../tracker-kdkmp-gcp/app',
    '/mnt/user-data/uploads/KDKMP/tracker-kdkmp-gcp/app',
  ]) {
    process.env.LEGACY_APP_DIR = d;
    if (h.legacyDir()) break;
    delete process.env.LEGACY_APP_DIR;
  }
}

export const legacyAvailable = () => !!h.legacyDir();
export const LEGACY_SALT = 'salt-uji';

/** runtime lama dengan data contoh + setup() + skenario operasional */
export function legacyWithScenario(n = 60) {
  const f = fx.buildFixture({ n });
  const L = h.createLegacy({ data: f.data, props: f.props });
  L.asOwner((c) => c.setup!());
  const r = sc.runScenario(L);
  return { L, ...r };
}
export const PNG = sc.PNG;
