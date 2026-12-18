import { pino, type Logger } from 'pino';

/**
 * Logger JSON terstruktur (dibaca Cloud Logging). Data rahasia & pribadi
 * dimasking di sumbernya: OTP, PIN, token, cookie, HP, KTP, rekening.
 */
export const REDACT_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.pin',
  '*.oldPin',
  '*.code',
  '*.otp',
  '*.token',
  '*.password',
  '*.hp',
  '*.no_hp',
  '*.no_ktp',
  '*.nik',
  '*.no_rekening',
];

export function createLogger(level: string): Logger {
  return pino({
    level,
    redact: { paths: REDACT_PATHS, censor: '[disamarkan]' },
    messageKey: 'message',
    formatters: { level: (label) => ({ severity: label.toUpperCase() }) },
    base: undefined,
  });
}
