/**
 * POST /api/v1/rpc/:method  { args: [...] }  ->  { result }
 * Padanan google.script.run.api(token, method, args): klien Vue memanggil method lama
 * 1:1 sehingga alur layar tidak berubah. Sesi dari cookie.
 */
import { Router } from 'express';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { parse } from '../../lib/validate.js';
import { ForbiddenError } from '../../lib/errors.js';
import { MGR_API, MSG } from '../../domain/auth/rules.js';
import { requireSession } from '../../middleware/session.js';
import type { AuthService } from '../auth/auth.service.js';
import { isMgr } from '../core/scope.js';
import { userCtx, type CtxDeps } from '../core/ctxFactory.js';
import { getMethod, runGuards, unknownMethod } from './registry.js';

const Body = z.object({ args: z.array(z.unknown()).max(10).default([]) });

/** jalankan satu method atas nama pengguna (dipakai route & uji paritas) */
export async function invoke(deps: CtxDeps, email: string, name: string, args: unknown[]): Promise<unknown> {
  const c = await userCtx(deps, email);
  if (isMgr(c.u) && !MGR_API.has(name)) throw new ForbiddenError(MSG.MANAGER_DITOLAK);
  const m = getMethod(name);
  if (!m) unknownMethod(name);
  await runGuards(c, m.guards, args);
  return m.write ? c.locked((x) => Promise.resolve(m.fn(x, args))) : m.fn(c, args);
}

export function rpcRoutes(env: Env, auth: AuthService, deps: CtxDeps): Router {
  const r = Router();
  r.post('/:method', requireSession(env, auth), async (req, res) => {
    const name = String(req.params.method);
    const { args } = parse(Body, req.body ?? {});
    const result = await invoke(deps, req.user!.email, name, args);
    res.json({ result: result === undefined ? null : result });
  });
  return r;
}
