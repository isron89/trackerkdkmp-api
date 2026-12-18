import { sql } from 'kysely';
import type { Db } from '../../lib/db.js';
import type { PinData } from '../../db/types.js';
import type { UserRow } from '../../domain/auth/user.js';

/** Akses data untuk modul auth. Hanya SQL; tanpa aturan bisnis. */
export class AuthRepo {
  constructor(private readonly db: Db) {}

  user(email: string, trx: Db = this.db): Promise<UserRow | undefined> {
    return trx
      .selectFrom('users')
      .select(['email', 'nama', 'jabatan', 'role', 'cakupan', 'status', 'pjs_sbm'])
      .where('email', '=', email)
      .executeTakeFirst();
  }

  async pinGet(key: string, trx: Db = this.db, forUpdate = false): Promise<PinData | null> {
    let q = trx.selectFrom('user_pin').select('data').where('pin_key', '=', key);
    if (forUpdate) q = q.forUpdate();
    const r = await q.executeTakeFirst();
    return r ? r.data : null;
  }

  async pinPut(key: string, data: PinData, trx: Db = this.db): Promise<void> {
    await trx
      .insertInto('user_pin')
      .values({ pin_key: key, data: JSON.stringify(data) })
      .onConflict((oc) => oc.column('pin_key').doUpdateSet({ data: JSON.stringify(data) }))
      .execute();
  }

  async pinDelete(key: string, trx: Db = this.db): Promise<void> {
    await trx.deleteFrom('user_pin').where('pin_key', '=', key).execute();
  }

  async otpGet(email: string, trx: Db, forUpdate = false) {
    let q = trx.selectFrom('otp_code').selectAll().where('email', '=', email);
    if (forUpdate) q = q.forUpdate();
    return q.executeTakeFirst();
  }

  async otpPut(email: string, h: string, n: number, exp: Date, trx: Db = this.db) {
    await trx
      .insertInto('otp_code')
      .values({ email, h, n, exp })
      .onConflict((oc) => oc.column('email').doUpdateSet({ h, n, exp }))
      .execute();
  }

  async otpDelete(email: string, trx: Db = this.db) {
    await trx.deleteFrom('otp_code').where('email', '=', email).execute();
  }

  async sessionInsert(s: { key: string; email: string; x: number; m: 'otp' | 'pin'; t: number }, trx: Db = this.db) {
    await trx
      .insertInto('sessions')
      .values({ key: s.key, email: s.email, kedaluwarsa: s.x, metode: s.m, dibuat: new Date(s.t), dibuat_ms: s.t })
      .execute();
  }

  sessionGet(key: string) {
    return this.db.selectFrom('sessions').selectAll().where('key', '=', key).executeTakeFirst();
  }

  async sessionDelete(key: string) {
    await this.db.deleteFrom('sessions').where('key', '=', key).execute();
  }

  async sessionPurgeExpired(nowMs: number): Promise<number> {
    const r = await this.db
      .deleteFrom('sessions')
      .where(sql<number>`kedaluwarsa`, '<=', nowMs)
      .executeTakeFirst();
    return Number(r.numDeletedRows);
  }

  async setLoginTerakhir(email: string, at: Date, trx: Db = this.db) {
    await trx.updateTable('users').set({ login_terakhir: at }).where('email', '=', email).execute();
  }

  async audit(
    row: { email: string; petugas: string | null; aksi: string; kdkmp_id?: string; detail?: string },
    trx: Db = this.db,
  ) {
    await trx
      .insertInto('audit')
      .values({
        timestamp: new Date(),
        email: row.email,
        petugas: row.petugas,
        aksi: row.aksi,
        kdkmp_id: row.kdkmp_id ?? '',
        detail: row.detail ?? '',
      })
      .execute();
  }

  async configValue(kunci: string): Promise<string | null> {
    const r = await this.db.selectFrom('config').select('nilai').where('kunci', '=', kunci).executeTakeFirst();
    return r?.nilai ?? null;
  }

  /** agenInfo_: master Agen, lalu PO jika belum ada di master */
  async agenNama(soldto: string): Promise<{ nama: string } | null> {
    if (!soldto) return null;
    const a = await this.db.selectFrom('agen').select('nama_agen').where('soldto', '=', soldto).executeTakeFirst();
    if (a) return { nama: a.nama_agen };
    const p = await this.db
      .selectFrom('po')
      .select('agen_nama')
      .where('agen_soldto', '=', soldto)
      .limit(1)
      .executeTakeFirst();
    return p ? { nama: p.agen_nama ?? '' } : null;
  }

  async kdkmpNama(ids: string[]): Promise<Record<string, string>> {
    if (!ids.length) return {};
    const rows = await this.db.selectFrom('kdkmp').select(['id', 'nama_koperasi']).where('id', 'in', ids).execute();
    return Object.fromEntries(rows.map((r) => [r.id, r.nama_koperasi]));
  }
}
