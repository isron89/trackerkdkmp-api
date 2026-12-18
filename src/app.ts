import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import type { Env } from './config/env.js';
import type { Db } from './lib/db.js';
import { Counter } from './lib/rateLimit.js';
import { Outbox, type MailTransport } from './lib/mailer.js';
import { type Clock, systemClock } from './lib/time.js';
import { noStore, securityHeaders } from './middleware/security.js';
import { csrfProtect } from './middleware/csrf.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { AuthService } from './modules/auth/auth.service.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { jobRoutes } from './modules/jobs/jobs.routes.js';
import { legacyJobs } from './modules/jobs/jobs.legacy.js';
import { fileRoutes } from './modules/files/files.routes.js';
import { rpcRoutes } from './modules/rpc/rpc.routes.js';
import { fileStoreFromEnv, type CtxDeps } from './modules/core/ctxFactory.js';
import type { FileStore } from './modules/files/store.js';
import './modules/rpc/all.js';

export interface AppDeps {
  env: Env;
  db: Db;
  log: Logger;
  mail: MailTransport;
  clock?: Clock;
  version?: string;
  files?: FileStore;
}

export function createApp(d: AppDeps): {
  app: Express;
  services: { auth: AuthService; outbox: Outbox; counter: Counter; ctx: CtxDeps };
} {
  const { env, db, log } = d;
  const clock = d.clock ?? systemClock;
  const counter = new Counter(db);
  const outbox = new Outbox(db, d.mail, log);
  const auth = new AuthService({
    db,
    salt: env.AUTH_SALT,
    counter,
    outbox,
    clock,
    appTitle: env.APP_TITLE,
    pinLegacyDualWrite: env.PIN_LEGACY_DUAL_WRITE,
  });

  const files = d.files ?? fileStoreFromEnv(env);
  const ctx: CtxDeps = { db, env, clock, log, outbox, files };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);
  app.use(
    pinoHttp({
      logger: log,
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string | undefined)?.slice(0, 64) || randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url?.startsWith('/healthz') ?? false },
    }),
  );
  app.use(securityHeaders());
  app.use('/healthz', healthRoutes(db, d.version ?? 'dev'));

  // Job: tanpa cookie/CSRF, dilindungi OIDC
  app.use(
    '/jobs',
    express.json({ limit: '16kb' }),
    noStore,
    jobRoutes(env, {
      'bersihkan-sesi': async () => ({ sesi: await auth.purgeSessions(), rateLimit: await counter.purge() }),
      'kirim-email': () => outbox.flush(),
      ...legacyJobs(ctx),
    }),
  );

  // Lampiran bertanda tangan (tanpa sesi, seperti versi lama: tautan bisa dibuka di tab baru)
  app.use(fileRoutes(db, files));

  // Method lama 1:1 (unggah base64 → batas body lebih besar)
  const rpc = express.Router();
  rpc.use(express.json({ limit: `${Math.ceil(env.UPLOAD_MAX_MB * 1.4) + 2}mb` }));
  rpc.use(cookieParser());
  rpc.use(noStore);
  rpc.use(csrfProtect(env));
  rpc.use(rpcRoutes(env, auth, ctx));
  app.use('/api/v1/rpc', rpc);

  // API untuk browser: cookie sesi + CSRF
  const api = express.Router();
  api.use(express.json({ limit: '1mb' }));
  api.use(cookieParser());
  api.use(noStore);
  api.use(csrfProtect(env));
  api.use(authRoutes(env, auth, counter));
  // Modul berikutnya dipasang di sini, mis.: api.use('/lokasi', requireSession(env, auth), lokasiRoutes(...))
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return { app, services: { auth, outbox, counter, ctx } };
}
