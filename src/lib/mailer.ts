import nodemailer from 'nodemailer';
import type { Logger } from 'pino';
import { sql } from 'kysely';
import type { Db } from './db.js';
import type { Env } from '../config/env.js';

export interface MailTransport {
  send(msg: { to: string; subject: string; html: string; fromName?: string }): Promise<void>;
}

export function smtpTransport(env: Env): MailTransport {
  const t = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE, // true = 465 TLS langsung; false = 587 STARTTLS / lokal
    requireTLS: !env.SMTP_SECURE && env.NODE_ENV === 'production',
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  const fromAddr = env.MAIL_FROM.match(/<([^>]+)>/)?.[1] ?? env.MAIL_FROM;
  return {
    async send({ to, subject, html, fromName }) {
      await t.sendMail({ from: fromName ? { name: fromName, address: fromAddr } : env.MAIL_FROM, to, subject, html });
    },
  };
}

/**
 * Antrean email (transactional outbox). Email dicoba kirim segera; bila gagal
 * tetap di antrean dan dicoba ulang oleh job `kirim-email`. Isi email (yang
 * bisa memuat OTP) dihapus dari DB setelah terkirim dan tidak ditulis ke log.
 */
export class Outbox {
  constructor(
    private readonly db: Db,
    private readonly transport: MailTransport,
    private readonly log: Logger,
  ) {}

  async enqueueAndTrySend(purpose: string, to: string, subject: string, html: string, fromName?: string) {
    const row = await this.db
      .insertInto('email_outbox')
      .values({ purpose, to_addr: to, subject, html, status: 'pending', last_error: null, sent_at: null })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.trySend(row.id, to, subject, html, fromName);
  }

  private async trySend(id: string, to: string, subject: string, html: string, fromName?: string) {
    try {
      await this.transport.send({ to, subject, html, ...(fromName ? { fromName } : {}) });
      await this.db
        .updateTable('email_outbox')
        .set({ status: 'sent', sent_at: new Date(), html: null, attempts: sql`attempts + 1` })
        .where('id', '=', id)
        .execute();
    } catch (e) {
      const msg = (e as Error).message;
      this.log.warn({ outboxId: id, purpose: 'email', err: msg }, 'kirim email gagal, akan dicoba ulang');
      await this.db
        .updateTable('email_outbox')
        .set({ attempts: sql`attempts + 1`, last_error: msg.slice(0, 500) })
        .where('id', '=', id)
        .execute();
    }
  }

  /** Job: kirim ulang yang tertunda. OTP yang lebih tua dari masa berlakunya dibuang. */
  async flush(maxAttempts = 5): Promise<{ sent: number; failed: number }> {
    await this.db
      .updateTable('email_outbox')
      .set({ status: 'failed', html: null, last_error: 'OTP kedaluwarsa sebelum terkirim' })
      .where('status', '=', 'pending')
      .where('purpose', '=', 'otp')
      .where('created_at', '<', sql<Date>`now() - interval '10 minutes'`)
      .execute();
    const rows = await this.db
      .selectFrom('email_outbox')
      .select(['id', 'to_addr', 'subject', 'html', 'attempts'])
      .where('status', '=', 'pending')
      .orderBy('created_at')
      .limit(100)
      .execute();
    let sent = 0;
    let failed = 0;
    for (const r of rows) {
      if (r.attempts >= maxAttempts || !r.html) {
        await this.db
          .updateTable('email_outbox')
          .set({ status: 'failed', html: null })
          .where('id', '=', r.id)
          .execute();
        failed++;
        continue;
      }
      await this.trySend(r.id, r.to_addr, r.subject, r.html);
      sent++;
    }
    return { sent, failed };
  }
}
