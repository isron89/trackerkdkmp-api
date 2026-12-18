# tracker-kdkmp-api

Backend Tracker KDKMP: **Node.js 24 LTS + Express 5 + TypeScript + PostgreSQL 16**.
Runtime Apps Script di `tracker-kdkmp-gcp`, dengan flow bisnis, pesan, hak akses, dan data yang sama.

Pasangan repo: [`tracker-kdkmp-web`](../tracker-kdkmp-web) (Vue 3.5). Keduanya berjalan di **satu domain** di belakang load balancer:
`/` -> web, `/api/*` dan `/jobs/*` -> api.

## Status

| Bagian                                                                                                    | Status                     |
| --------------------------------------------------------------------------------------------------------- | -------------------------- |
| Fondasi: config (zod), logger (pino + masking), error tunggal, header keamanan, health, graceful shutdown | ✅                         |
| Skema DB awal + tabel login/antrean                                             | ✅ (`db/migrations`)       |
| Modul `auth`: loginStart, OTP, PIN, logout, me, setPin, adopsi sesi lama                                  | ✅ diport + tes            |
| Job: bersihkan sesi, kirim ulang email                                                                    | ✅                         |
| 50+ method lain (lokasi, trx, bulk, stok, SIMELON, MAP, laporan, …)                                       |

## Mulai cepat (lokal)

```bash
nvm use                     # Node 24.24.0
cp .env.example .env
docker compose up -d db mail
npm ci
npm run migrate:dev
npm run dev                 # http://localhost:8080 , email OTP di http://localhost:8025
```

### User admin pertama (seeder)

Membuat 1 user **Pusat** (padanan `ensureOwnerUser_`: Nama "Pemilik aplikasi", Jabatan "Admin Tracker", Cakupan "Semua", Aktif).
Idempotent: bila email sudah ada, data tidak diubah.

```bash
SEED_ADMIN_EMAIL=admin@contoh.co.id npm run seed:admin:dev                         # lokal (tsx)
SEED_ADMIN_EMAIL=admin@contoh.co.id SEED_ADMIN_PIN=385194 npm run seed:admin:dev   # lokal + PIN awal
SEED_ADMIN_EMAIL=admin@contoh.co.id npm run seed:admin                             # hasil build / Cloud Run Job
```

Admin lalu masuk dengan OTP dan membuat PIN sendiri. `SEED_ADMIN_PIN` ditolak di prod.

Tes memakai Postgres sungguhan (`TEST_DATABASE_URL`, default `postgres://kdkmp:kdkmp@localhost:5432/kdkmp_test`):

```bash
createdb -h localhost -U kdkmp kdkmp_test   # sekali
npm test
```

## Perintah

| Perintah                              | Fungsi                                             |
| ------------------------------------- | -------------------------------------------------- |
| `npm run dev`                         | server dengan reload otomatis                      |
| `npm run build` / `npm start`         | kompilasi ke `dist/` / jalankan hasil build        |
| `npm run migrate` / `migrate:dev`     | jalankan migrasi SQL (`db/migrations`, hanya maju) |
| `npm run openapi`                     | bangkitkan `openapi.json` (kontrak dengan web)     |
| `npm run openapi:check`               | gagal jika `openapi.json` belum diperbarui (CI)    |
| `npm run lint` / `typecheck` / `test` | gerbang mutu                                       |
| `npm run audit:prod`                  | cek CVE dependensi produksi                        |

## Struktur

```
src/
  index.ts            start server + graceful shutdown (SIGTERM Cloud Run)
  app.ts              susun middleware & router (bisa dites tanpa listen)
  config/env.ts       validasi environment (zod)
  lib/                db (Kysely + pg), logger, mailer + outbox, rateLimit (Postgres), time (WIB), legacyHash, password (argon2id)
  middleware/         security, csrf, session (cookie), access (Pusat/Admin/Agen/Manager), loginLimit, errorHandler
  domain/<area>/      ATURAN BISNIS MURNI hasil port .gs (tanpa I/O) → diuji paritas
  modules/<modul>/    <modul>.routes.ts → .service.ts → .repo.ts, + .schema.ts (zod + OpenAPI)
  openapi/            registry + generator openapi.json
db/migrations/        NNNN_nama.sql (dijalankan Cloud Run Job sebelum rollout)
test/unit/            aturan domain
test/api/             supertest + Postgres
infra/setup-gcp.sh    penyiapan GCP sekali per lingkungan
cloudbuild.yaml       build -> migrasi -> deploy
infra/github/ci.yml   workflow GitHub Actions (salin ke .github/workflows/ci.yml saat repo dibuat)
```

Lapisan dan batasannya mengikuti `00_RENCANA_MIGRASI.md §3.3`.

## Kontrak dengan frontend

1. Setiap endpoint punya skema zod di `<modul>.schema.ts` dan didaftarkan ke `registry`.
2. `npm run openapi` menulis `openapi.json`; file ini di-commit dan diperiksa CI.
3. Repo web menjalankan `npm run api:types` untuk tipe TypeScript dari file ini.
   Perubahan kontrak yang tidak kompatibel = naikkan versi path (`/api/v2`) atau koordinasikan rilis keduanya.

## Keamanan

- Token sesi di **cookie HttpOnly, Secure, SameSite=Strict** (`__Host-kdkmp_sid`), tidak lagi di `localStorage`.
  Format kunci `S_<hash_(token)>` tetap, jadi sesi aplikasi lama bisa dipindah (`POST /api/v1/auth/session/adopt`).
- Permintaan yang mengubah data wajib header `X-CSRF-Token` = isi cookie `__Host-kdkmp_csrf`, dan `Origin` = `APP_ORIGIN`.
- PIN di-hash **argon2id**. PIN format lama tetap diterima lalu di-rehash saat login berhasil.
  Selama jendela rollback (`PIN_LEGACY_DUAL_WRITE=true`) hash format lama ikut disimpan agar aplikasi lama tetap bisa dipakai bila rollback.
  Setelah H+30 cutover: set `false` dan jalankan pembersihan hash lama.
- `AUTH_SALT` di Secret Manager, bukan di tabel.
