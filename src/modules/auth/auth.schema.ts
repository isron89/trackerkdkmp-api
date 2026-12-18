import { z } from 'zod';
import { registry } from '../../openapi/registry.js';
import { AUTH } from '../../domain/auth/rules.js';

/*
 * Skema input longgar (string): pesan validasi bisnis (format email, PIN lemah)
 */
export const EmailBody = registry.register('EmailBody', z.object({ email: z.string().max(320) }));
export const PinLoginBody = registry.register(
  'PinLoginBody',
  z.object({ email: z.string().max(320), pin: z.string().max(20) }),
);
export const OtpVerifyBody = registry.register(
  'OtpVerifyBody',
  z.object({ email: z.string().max(320), code: z.string().max(20) }),
);
export const SetPinBody = registry.register(
  'SetPinBody',
  z.object({ pin: z.string().max(20), oldPin: z.string().max(20).optional() }),
);
export const AdoptBody = registry.register('AdoptBody', z.object({ token: z.string().regex(/^[0-9a-f]{64}$/i) }));

export const Role = registry.register('Role', z.enum(AUTH.ROLES));
export const PubUser = registry.register(
  'PubUser',
  z.object({
    email: z.string(),
    nama: z.string().nullable(),
    jabatan: z.string().nullable(),
    role: Role,
    cakupan: z.string().nullable(),
    kelola: z.boolean(),
    pjs: z.array(z.string()).optional(),
    agen: z.string().optional(),
    cakupanLabel: z.string().optional(),
  }),
);
export const LoginResponse = registry.register(
  'LoginResponse',
  z.object({ user: PubUser, needPin: z.boolean(), canResetPin: z.boolean(), expiresAt: z.number() }),
);
export const MeResponse = registry.register(
  'MeResponse',
  z.object({
    user: PubUser,
    session: z.object({ metode: z.enum(['otp', 'pin']), kedaluwarsa: z.number(), dibuat: z.number() }),
  }),
);
export const ErrorResponse = registry.register(
  'ErrorResponse',
  z.object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.unknown().optional(),
      requestId: z.string().optional(),
    }),
  }),
);

const json = <T extends z.ZodType>(schema: T) => ({ content: { 'application/json': { schema } } });
const err = (description: string) => ({ description, ...json(ErrorResponse) });

/*
 * Keamanan: cookie sesi HttpOnly + header X-CSRF-Token (double-submit). Didokumentasikan
 * sebagai security scheme, bukan parameter.
 */
registry.registerComponent('securitySchemes', 'session', { type: 'apiKey', in: 'cookie', name: '__Host-kdkmp_sid' });
registry.registerComponent('securitySchemes', 'csrf', { type: 'apiKey', in: 'header', name: 'X-CSRF-Token' });
const csrfOnly = [{ csrf: [] }];
const sessionCsrf = [{ session: [], csrf: [] }];

registry.registerPath({
  method: 'get',
  path: '/api/v1/auth/csrf',
  tags: ['auth'],
  summary: 'Terbitkan token CSRF (cookie + body)',
  responses: { 200: { description: 'OK', ...json(z.object({ csrfToken: z.string() })) } },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/start',
  tags: ['auth'],
  summary: 'loginStart: cek email & apakah sudah punya PIN',
  security: csrfOnly,
  request: { body: json(EmailBody) },
  responses: {
    200: { description: 'OK', ...json(z.object({ hasPin: z.boolean() })) },
    400: err('Email tidak valid / tidak aktif'),
    429: err('Terlalu banyak percobaan'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/pin',
  tags: ['auth'],
  summary: 'verifyPin: masuk dengan PIN (set cookie sesi)',
  security: csrfOnly,
  request: { body: json(PinLoginBody) },
  responses: {
    200: { description: 'OK', ...json(LoginResponse) },
    400: err('PIN salah / terkunci / belum dibuat'),
    429: err('Terlalu banyak percobaan'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/otp',
  tags: ['auth'],
  summary: 'requestOtp: kirim kode OTP ke email',
  security: csrfOnly,
  request: { body: json(EmailBody) },
  responses: {
    200: { description: 'OK', ...json(z.object({ ok: z.literal(true), to: z.string() })) },
    400: err('Email tidak valid'),
    429: err('Batas permintaan kode'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/otp/verify',
  tags: ['auth'],
  summary: 'verifyOtp: masuk dengan kode OTP (set cookie sesi)',
  security: csrfOnly,
  request: { body: json(OtpVerifyBody) },
  responses: { 200: { description: 'OK', ...json(LoginResponse) }, 400: err('Kode salah / kedaluwarsa') },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/session/adopt',
  tags: ['auth'],
  summary: 'Pindahkan sesi aplikasi lama (token localStorage) ke cookie HttpOnly — hanya untuk masa cutover',
  security: csrfOnly,
  request: { body: json(AdoptBody) },
  responses: { 200: { description: 'OK', ...json(MeResponse) }, 401: err('Sesi tidak valid') },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout',
  tags: ['auth'],
  summary: 'logout',
  security: sessionCsrf,
  responses: { 200: { description: 'OK', ...json(z.object({ ok: z.literal(true) })) } },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/me',
  tags: ['auth'],
  summary: 'Pengguna & sesi saat ini (method lama: me)',
  security: [{ session: [] }],
  responses: { 200: { description: 'OK', ...json(MeResponse) }, 401: err('AUTH: …') },
});
registry.registerPath({
  method: 'put',
  path: '/api/v1/me/pin',
  tags: ['auth'],
  summary: 'setPin: buat / ganti PIN',
  security: csrfOnly,
  request: { body: json(SetPinBody) },
  responses: {
    200: { description: 'OK', ...json(z.object({ ok: z.literal(true) })) },
    400: err('PIN lemah / PIN lama salah'),
    401: err('AUTH: …'),
  },
});
