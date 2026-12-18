import pg from 'pg';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/lib/db.js';
import { loadEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/lib/logger.js';
import { MIGRATIONS_DIR, migrate } from '../../src/db/migrate.js';
import type { MailTransport } from '../../src/lib/mailer.js';

export const SALT = 'salt-uji-0000-0000-0000-000000000000';
export const DB_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kdkmp:kdkmp@localhost:5432/kdkmp_test';

/** Kosongkan skema lalu jalankan semua migrasi (tes API memakai Postgres sungguhan). */
export async function freshDb() {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
  await migrate(DB_URL, MIGRATIONS_DIR, () => undefined);
}

export function makeApp(over: Record<string, string> = {}) {
  const env = loadEnv({
    NODE_ENV: 'test',
    APP_ORIGIN: 'http://localhost:5173',
    DATABASE_URL: DB_URL,
    AUTH_SALT: SALT,
    COOKIE_SECURE: 'false',
    SESSION_COOKIE: 'kdkmp_sid',
    CSRF_COOKIE: 'kdkmp_csrf',
    LOG_LEVEL: 'fatal',
    ...over,
  });
  const sent: { to: string; subject: string; html: string }[] = [];
  const mail: MailTransport = {
    send: (m) => {
      sent.push(m);
      return Promise.resolve();
    },
  };
  const { db } = createDb(DB_URL, 4);
  const { app, services } = createApp({ env, db, log: createLogger('fatal'), mail });
  return { app, db, sent, services, env };
}
