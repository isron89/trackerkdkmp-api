import { Router, type Response } from 'express';
import type { Env } from '../../config/env.js';
import { cookie } from '../../lib/cookies.js';
import { parse } from '../../lib/validate.js';
import { issueCsrf } from '../../middleware/csrf.js';
import { clearSessionCookie, requireSession, setSessionCookie } from '../../middleware/session.js';
import { legacyMethod } from '../../middleware/access.js';
import { loginIpLimit } from '../../middleware/loginLimit.js';
import type { Counter } from '../../lib/rateLimit.js';
import type { AuthService, LoginResult } from './auth.service.js';
import { AdoptBody, EmailBody, OtpVerifyBody, PinLoginBody, SetPinBody } from './auth.schema.js';

export function authRoutes(env: Env, auth: AuthService, counter: Counter): Router {
  const r = Router();
  const ipLimit = loginIpLimit(counter, env.LOGIN_IP_MAX, env.LOGIN_IP_WINDOW_SEC);
  const session = requireSession(env, auth);

  const loggedIn = (res: Response, out: LoginResult) => {
    setSessionCookie(res, env, out.token, out.expiresAt);
    issueCsrf(res, env); // token CSRF baru setiap kali sesi berganti
    res.json({ user: out.user, needPin: out.needPin, canResetPin: out.canResetPin, expiresAt: out.expiresAt });
  };

  r.get('/auth/csrf', (_req, res) => {
    res.json({ csrfToken: issueCsrf(res, env) });
  });

  r.post('/auth/start', ipLimit, async (req, res) => {
    const b = parse(EmailBody, req.body);
    res.json(await auth.loginStart(b.email));
  });

  r.post('/auth/pin', ipLimit, async (req, res) => {
    const b = parse(PinLoginBody, req.body);
    loggedIn(res, await auth.verifyPin(b.email, b.pin));
  });

  r.post('/auth/otp', ipLimit, async (req, res) => {
    const b = parse(EmailBody, req.body);
    res.json(await auth.requestOtp(b.email));
  });

  r.post('/auth/otp/verify', ipLimit, async (req, res) => {
    const b = parse(OtpVerifyBody, req.body);
    loggedIn(res, await auth.verifyOtp(b.email, b.code));
  });

  // Masa cutover: browser yang masih menyimpan token lama di localStorage menukarnya ke cookie sekali saja.
  r.post('/auth/session/adopt', ipLimit, async (req, res) => {
    const b = parse(AdoptBody, req.body);
    const { user, ses } = await auth.authenticate(b.token.toLowerCase());
    setSessionCookie(res, env, b.token.toLowerCase(), ses.x);
    issueCsrf(res, env);
    res.json({ user: await auth.pub(user), session: { metode: ses.m, kedaluwarsa: ses.x, dibuat: ses.t } });
  });

  r.post('/auth/logout', async (req, res) => {
    await auth.logout(cookie(req, env.SESSION_COOKIE));
    clearSessionCookie(res, env);
    res.json({ ok: true });
  });

  r.get('/me', session, legacyMethod('me'), async (req, res) => {
    const ses = req.ses!;
    res.json({ user: await auth.pub(req.user!), session: { metode: ses.m, kedaluwarsa: ses.x, dibuat: ses.t } });
  });

  r.put('/me/pin', session, legacyMethod('setPin'), async (req, res) => {
    const b = parse(SetPinBody, req.body);
    res.json(await auth.setPin(req.user!, req.ses!, b.pin, b.oldPin));
  });

  return r;
}
