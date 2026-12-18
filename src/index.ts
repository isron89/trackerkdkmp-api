import { loadEnv } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { createDb } from './lib/db.js';
import { smtpTransport } from './lib/mailer.js';
import { createApp } from './app.js';

const env = loadEnv();
const log = createLogger(env.LOG_LEVEL);
const { db, pool } = createDb(env.DATABASE_URL, env.DB_POOL_MAX);
const { app } = createApp({ env, db, log, mail: smtpTransport(env), version: process.env.K_REVISION ?? 'local' });

const server = app.listen(env.PORT, () => log.info({ port: env.PORT }, 'tracker-kdkmp-api siap'));
server.keepAliveTimeout = 65_000; // > idle timeout load balancer GCP (60 dtk)

/** Cloud Run mengirim SIGTERM lalu memberi ±10 dtk: selesaikan request yang berjalan, tutup pool. */
let closing = false;
function shutdown(sig: string) {
  if (closing) return;
  closing = true;
  log.info({ sig }, 'mematikan server');
  server.close(async () => {
    await db.destroy().catch(() => undefined);
    log.info('server berhenti');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 9_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (e) => log.error({ err: e }, 'unhandledRejection'));
void pool;
