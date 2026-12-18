/**
 * Penyimpanan lampiran: pengganti DriveApp di runtime lama (lib/gas.js + lib/gcs.js).
 *  - isi file  : Cloud Storage objek `<GCS_PREFIX><id>` (sama dengan aplikasi lama → file
 *                lama tidak perlu disalin), atau folder lokal / memori untuk pengembangan & tes
 *  - metadata  : tabel gcs_file / gcs_folder (dari gas_file / gas_folder)
 *  - tautan    : /f/<id>?s=<HMAC-SHA256(FILE_KEY, id) base64url 22 karakter> — format lama
 */
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'kysely';
import { GoogleAuth } from 'google-auth-library';
import type { AnyDb } from '../../legacy/book.js';

export interface BlobStore {
  put(id: string, buf: Buffer, mime: string): Promise<void>;
  get(id: string): Promise<Buffer | null>;
}

export class MemBlobStore implements BlobStore {
  readonly m = new Map<string, Buffer>();
  put(id: string, buf: Buffer) {
    this.m.set(id, buf);
    return Promise.resolve();
  }
  get(id: string) {
    return Promise.resolve(this.m.get(id) ?? null);
  }
}

export class LocalBlobStore implements BlobStore {
  constructor(private dir: string) {}
  async put(id: string, buf: Buffer) {
    await mkdir(this.dir, { recursive: true });
    await writeFile(path.join(this.dir, path.basename(id)), buf);
  }
  async get(id: string) {
    try {
      return await readFile(path.join(this.dir, path.basename(id)));
    } catch {
      return null;
    }
  }
}

export class GcsBlobStore implements BlobStore {
  private auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/devstorage.read_write'] });
  constructor(
    private bucket: string,
    private prefix: string,
  ) {}
  private async headers() {
    const t = await this.auth.getAccessToken();
    return { Authorization: `Bearer ${t ?? ''}` };
  }
  async put(id: string, buf: Buffer, mime: string) {
    const u = `https://storage.googleapis.com/upload/storage/v1/b/${this.bucket}/o?uploadType=media&name=${encodeURIComponent(this.prefix + id)}`;
    for (let k = 0; k < 3; k++) {
      const r = await fetch(u, {
        method: 'POST',
        headers: { ...(await this.headers()), 'Content-Type': mime || 'application/octet-stream' },
        body: new Uint8Array(buf),
      });
      if (r.ok) return;
      if (r.status < 500 && r.status !== 429) throw new Error(`Gagal menyimpan file ke Cloud Storage (${r.status})`);
      await new Promise((s) => setTimeout(s, 500 * (k + 1)));
    }
    throw new Error('Gagal menyimpan file ke Cloud Storage');
  }
  async get(id: string) {
    const r = await fetch(
      `https://storage.googleapis.com/storage/v1/b/${this.bucket}/o/${encodeURIComponent(this.prefix + id)}?alt=media`,
      { headers: await this.headers() },
    );
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Gagal membaca file dari Cloud Storage (${r.status})`);
    return Buffer.from(await r.arrayBuffer());
  }
}

export interface FileMeta {
  id: string;
  name: string;
  mime: string;
  size: number;
  folder: string;
  created: string;
  trashed: boolean;
}

export class FileStore {
  constructor(
    readonly blobs: BlobStore,
    private key: string,
    private origin: string,
  ) {
    if (!key) this.key = randomBytes(32).toString('hex'); // tanpa FILE_KEY: kunci acak per proses (seperti lib/gas.js)
  }
  sign(id: string) {
    return createHmac('sha256', this.key).update(String(id)).digest('base64url').slice(0, 22);
  }
  url(id: string) {
    return `${this.origin}/f/${id}?s=${this.sign(id)}`;
  }
  /** id baru format Drive-like lama: '1' + 32 karakter */
  newId() {
    return '1' + randomBytes(24).toString('base64url').replace(/[-_]/g, 'x').slice(0, 32);
  }
  async meta(db: AnyDb, id: string): Promise<FileMeta | null> {
    const r =
      await sql<FileMeta>`SELECT id, name, mime, size::float8 AS size, folder, created::text AS created, trashed FROM gcs_file WHERE id = ${id}`.execute(
        db,
      );
    return r.rows[0] ?? null;
  }
  /** folder anak bernama `name` di `parent` */
  async folder(db: AnyDb, parent: string, name: string): Promise<string> {
    const r = await sql<{
      id: string;
    }>`SELECT id FROM gcs_folder WHERE parent = ${parent} AND name = ${name} ORDER BY id LIMIT 1`.execute(db);
    if (r.rows[0]) return r.rows[0].id;
    const id = this.newId();
    await sql`INSERT INTO gcs_folder (id, name, parent) VALUES (${id}, ${name}, ${parent})`.execute(db);
    return id;
  }
  /** folder akar bernama (folder_(prop, name) lama: id disimpan di app_prop) */
  async rootFolder(db: AnyDb, prop: string, name: string): Promise<string> {
    const p = await sql<{ v: string }>`SELECT v FROM app_prop WHERE k = ${prop}`.execute(db);
    if (p.rows[0]?.v) return p.rows[0].v;
    const id = await this.folder(db, 'root', name);
    await sql`INSERT INTO app_prop (k, v) VALUES (${prop}, ${id}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`.execute(
      db,
    );
    return id;
  }
  async folderName(db: AnyDb, id: string): Promise<string | null> {
    const r = await sql<{ name: string }>`SELECT name FROM gcs_folder WHERE id = ${id}`.execute(db);
    return r.rows[0]?.name ?? null;
  }
  /** simpan isi lalu metadata (isi dulu: metadata tanpa isi tidak pernah terjadi) */
  async create(db: AnyDb, folder: string, name: string, mime: string, buf: Buffer, created: Date): Promise<FileMeta> {
    const id = this.newId();
    await this.blobs.put(id, buf, mime);
    await sql`INSERT INTO gcs_file (id, name, mime, size, folder, created, trashed) VALUES (${id}, ${name}, ${mime}, ${buf.length}, ${folder}, ${created.toISOString()}, false)`.execute(
      db,
    );
    return { id, name, mime, size: buf.length, folder, created: created.toISOString(), trashed: false };
  }
}

export const uuid = () => randomUUID();
