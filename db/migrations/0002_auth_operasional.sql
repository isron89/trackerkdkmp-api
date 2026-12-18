-- 0002 Tabel pengganti CacheService / Script Properties untuk login.

-- OTP aktif (pengganti OTPV_<hash> / cache OTP_<email>). Hanya hash yang disimpan.
CREATE TABLE otp_code (
  email text PRIMARY KEY,
  h     text        NOT NULL,           -- hash_(email + '|' + code)
  n     integer     NOT NULL DEFAULT 0, -- jumlah salah
  exp   timestamptz NOT NULL
);

-- Penghitung bersama: rate limit IP login, jeda OTP 60 dtk, OTP per jam / per hari.
CREATE TABLE rate_limit (
  key      text PRIMARY KEY,
  n        integer     NOT NULL,
  reset_at timestamptz NOT NULL
);
CREATE INDEX rate_limit_reset_idx ON rate_limit (reset_at);

-- Antrean email (OTP, laporan, NEED UPDATE) dengan retry. Isi (html) dihapus setelah terkirim.
CREATE TABLE email_outbox (
  id         bigserial PRIMARY KEY,
  purpose    text        NOT NULL,      -- otp | laporan | cek_ulang
  to_addr    text        NOT NULL,
  subject    text        NOT NULL,
  html       text,
  status     text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts   integer     NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz
);
CREATE INDEX email_outbox_pending_idx ON email_outbox (created_at) WHERE status = 'pending';

CREATE INDEX sessions_kedaluwarsa_idx ON sessions (kedaluwarsa);
