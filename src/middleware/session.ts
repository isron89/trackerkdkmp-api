import type { CookieOptions, RequestHandler, Response } from 'express';
import type { Env } from '../config/env.js';
import { cookie } from '../lib/cookies.js';
import type { AuthService, Session } from '../modules/auth/auth.service.js';
import type { UserRow } from '../domain/auth/user.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: UserRow;
    ses?: Session;
    sessionToken?: string;
  }
}

export function sessionCookieOptions(env: Env, expiresAt?: number): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/',
    ...(expiresAt ? { expires: new Date(expiresAt) } : {}),
  };
}

export function setSessionCookie(res: Response, env: Env, token: string, expiresAt: number) {
  res.cookie(env.SESSION_COOKIE, token, sessionCookieOptions(env, expiresAt));
}

export function clearSessionCookie(res: Response, env: Env) {
  res.clearCookie(env.SESSION_COOKIE, sessionCookieOptions(env));
}

/** Wajib login. Padanan auth_(token) di setiap panggilan api(). */
export function requireSession(env: Env, auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token = cookie(req, env.SESSION_COOKIE);
    try {
      const { user, ses } = await auth.authenticate(token);
      req.user = user;
      req.ses = ses;
      req.sessionToken = token;
      next();
    } catch (e) {
      clearSessionCookie(res, env);
      next(e);
    }
  };
}
