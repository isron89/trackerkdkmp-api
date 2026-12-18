/**
 * Kesalahan yang aman ditampilkan ke pengguna. `message` memakai teks yang SAMA
 * dengan aplikasi lama, karena pengguna dan panduan sudah mengenal pesan tersebut.
 */
export class AppError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = 'BAD_REQUEST',
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** Sesi tidak ada / berakhir / akun nonaktif. Pesan diawali "AUTH:". */
export class AuthError extends AppError {
  constructor(message: string) {
    super(message, 401, 'AUTH');
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string) {
    super(message, 403, 'FORBIDDEN');
  }
}

export class TooManyError extends AppError {
  constructor(message: string) {
    super(message, 429, 'TOO_MANY');
  }
}
