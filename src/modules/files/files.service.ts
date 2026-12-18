/**
 * Lampiran: uploadFile_, uploadType_, verifyUpload_, getFilePreview_, getFileView_ (Code.gs:581–500, Trx.gs:46)
 * Perilaku = mode GCP aplikasi lama (GCP_RUNTIME): browser memuat isi langsung dari /f/:id?s=.
 */
import { sql } from 'kysely';
import { fmtDate, str } from '../../legacy/gas.js';
import { LAMPIRAN } from '../../legacy/sheets.js';
import { readSheet } from '../../legacy/book.js';
import { fail, type Ctx } from '../core/ctx.js';

export const UPLOAD_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const IMG_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/bmp': 'bmp',
};
export const INLINE_OK = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'application/pdf',
]);
export const ROOT_FOLDER = 'Tracker KDKMP - Lampiran';

export function uploadType(name: unknown, mime: unknown) {
  let ext = (/\.([a-z0-9]{2,5})$/.exec(str(name).toLowerCase()) || [])[1] || '';
  const m = str(mime).toLowerCase();
  if (!ext && IMG_EXT[m]) ext = IMG_EXT[m];
  if (!UPLOAD_TYPES[ext])
    fail(
      'Jenis file tidak diizinkan' +
        (ext ? ' (.' + ext + ')' : '') +
        '. Gunakan foto (JPG/PNG/HEIC) atau dokumen PDF / Word / Excel.',
    );
  return { ext, mime: UPLOAD_TYPES[ext]! };
}

/** signature isi berkas (magic bytes) — tambahan keamanan: isi harus cocok dengan jenis yang diklaim */
function contentOk(ext: string, b: Buffer): boolean {
  const h = b.subarray(0, 12);
  const starts = (...x: number[]) => x.every((v, i) => h[i] === v);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return starts(0xff, 0xd8, 0xff);
    case 'png':
      return starts(0x89, 0x50, 0x4e, 0x47);
    case 'gif':
      return starts(0x47, 0x49, 0x46);
    case 'webp':
      return starts(0x52, 0x49, 0x46, 0x46) && h.subarray(8, 12).toString() === 'WEBP';
    case 'bmp':
      return starts(0x42, 0x4d);
    case 'heic':
    case 'heif':
      return h.subarray(4, 8).toString() === 'ftyp';
    case 'pdf':
      return h.subarray(0, 5).toString() === '%PDF-';
    case 'docx':
    case 'xlsx':
      return starts(0x50, 0x4b, 0x03, 0x04);
    case 'doc':
    case 'xls':
      return starts(0xd0, 0xcf, 0x11, 0xe0);
    default:
      return false;
  }
}

/** uploadFile_ (Code.gs:592) */
export async function uploadFile(c: Ctx, idv: unknown, fieldv: unknown, name: unknown, mime: unknown, b64: unknown) {
  const id = str(idv);
  if (!idv) fail('ID kosong');
  if (typeof b64 !== 'string' || !b64) fail('Isi file kosong.');
  const max = c.env.UPLOAD_MAX_MB;
  if (b64.length > max * 1398102) fail('Ukuran file melebihi ' + max + ' MB.');
  const ty = uploadType(name, mime);
  const field = str(fieldv || 'file')
    .replace(/[^\w-]+/g, '_')
    .substring(0, 40);
  const buf = Buffer.from(b64, 'base64');
  if (!contentOk(ty.ext, buf)) fail('Isi file tidak sesuai dengan jenisnya (.' + ty.ext + ').');
  const root = await c.files.rootFolder(c.db, 'ROOT_FOLDER_ID', ROOT_FOLDER);
  const fd = await c.files.folder(c.db, root, id);
  const t = c.clock.now();
  const stamp = fmtDate(t, 'yyyyMMdd_HHmmss');
  const safe =
    str(name || 'file')
      .replace(/[^\w.-]+/g, '_')
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .substring(0, 80) +
    '.' +
    ty.ext;
  const f = await c.files.create(c.db, fd, field + '_' + stamp + '_' + safe, ty.mime, buf, t);
  return { fileId: f.id, name: f.name, url: c.files.url(f.id), mime: ty.mime };
}

/** verifyUpload_ (Trx.gs:46): file harus berada di folder bernama ID KDKMP */
export async function verifyUpload(c: Ctx, fileId: string, id: string): Promise<boolean> {
  const m = await c.files.meta(c.db, fileId);
  if (!m) return false;
  return (await c.files.folderName(c.db, m.folder)) === id;
}

async function lampRow(c: Ctx, fileId: string) {
  const r = await readSheet(c.db, LAMPIRAN, { where: sql`file_id = ${fileId}`, limit: 1 });
  if (!r[0]) fail('File tidak terdaftar di tracker.');
  return r[0];
}

/** getFilePreview_ (Code.gs:477), mode GCP */
export async function filePreview(c: Ctx, fileId: unknown) {
  await lampRow(c, str(fileId));
  const m = await c.files.meta(c.db, str(fileId));
  if (!m) fail('File tidak ditemukan');
  return /^image\//.test(m.mime) ? c.files.url(m.id) : null;
}

/** getFileView_ (Code.gs:489), mode GCP */
export async function fileView(c: Ctx, fileId: unknown) {
  const r = await lampRow(c, str(fileId));
  const m = await c.files.meta(c.db, str(fileId));
  if (!m) fail('File tidak ditemukan');
  const url = c.files.url(m.id);
  return {
    name: m.name,
    mime: m.mime,
    size: m.size,
    ts: str(r.Timestamp),
    id: str(r.ID),
    field: str(r.Field),
    petugas: str(r.Petugas),
    url,
    src: url,
  };
}
