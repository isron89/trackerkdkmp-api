import { readFile, writeFile } from 'node:fs/promises';
import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { registry } from './registry.js';
// daftarkan semua modul
import '../modules/auth/auth.schema.js';

/**
 * Bangkitkan openapi.json (kontrak dengan tracker-kdkmp-web).
 *   npm run openapi         -> tulis file
 *   npm run openapi:check   -> gagal bila file belum diperbarui (dipakai CI)
 */
const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
const doc = new OpenApiGeneratorV31(registry.definitions).generateDocument({
  openapi: '3.1.0',
  info: {
    title: 'Tracker KDKMP API',
    version: pkg.version,
    description:
      'Kontrak API antara tracker-kdkmp-api dan tracker-kdkmp-web. Sesi memakai cookie HttpOnly; permintaan yang mengubah data wajib header X-CSRF-Token.',
  },
  servers: [{ url: '/' }],
});
const out = JSON.stringify(doc, null, 2) + '\n';
const args = process.argv.slice(2);
const check = args.includes('--check');
const file = args.find((a) => !a.startsWith('--')) ?? 'openapi.json';
if (check) {
  const cur = await readFile(file, 'utf8').catch(() => '');
  if (cur !== out) {
    console.error(`${file} tidak sesuai dengan kode. Jalankan: npm run openapi`);
    process.exit(1);
  }
  console.log(`${file} sesuai`);
} else {
  await writeFile(file, out);
  console.log(`tulis ${file}`);
}
