#!/usr/bin/env bash
# =============================================================================
#  Migrasi data dari Cloud SQL aplikasi lama (tracker-kdkmp-gcp) ke tracker-kdkmp-api.
#  Dijalankan dari Cloud Shell, di folder repo tracker-kdkmp-api, per langkah:
#
#    bash infra/migrasi-data.sh cek        cek konfigurasi & akses
#    bash infra/migrasi-data.sh siapkan    user DB read-only di DB lama, salin secret, izin bucket
#    bash infra/migrasi-data.sh precheck   temuan data
#    bash infra/migrasi-data.sh gladi      ETL penuh + rekonsiliasi ke DB baru
#    bash infra/migrasi-data.sh cutover    freeze aplikasi lama, backup, ETL final, aktifkan job baru
#    bash infra/migrasi-data.sh rollback   buka lagi aplikasi lama (sebelum trafik dipindah ke LB baru)
#
#  Prasyarat: infra/setup-gcp.sh sudah dijalankan (Cloud SQL baru, secret kdkmp-database-url terisi,
#  `gcloud run jobs execute kdkmp-api-migrate` sudah membuat skema). Akun gcloud Anda perlu
#  cloudsql.admin + secretmanager.admin + run.admin + cloudscheduler.admin di kedua proyek.
#
#  Keamanan: AUTH_SALT, FILE_KEY, kata sandi DB tidak pernah diprint atau ditulis ke file; dipindah
#  lewat pipe ke Secret Manager. Laporan ETL berisi contoh baris (data pribadi): simpan di Cloud Shell.
# =============================================================================
set -euo pipefail

# ---------- konfigurasi (bisa di-override lewat env) ----------
OLD_PROJECT="${OLD_PROJECT:?isi OLD_PROJECT = proyek GCP aplikasi lama}"
OLD_REGION="${OLD_REGION:-asia-southeast2}"
OLD_SQL="${OLD_SQL:-tracker-db}"           # install.sh lama
OLD_DB="${OLD_DB:-tracker}"
OLD_USER="${OLD_USER:-tracker}"            # pemilik tabel gas_* (kata sandi di secret kdkmp-db-pass)
OLD_SERVICE="${OLD_SERVICE:-tracker-kdkmp}"
OLD_BUCKET="${OLD_BUCKET:-$OLD_PROJECT-kdkmp-files}"
OLD_JOBS="${OLD_JOBS:-kdkmp-refresh-index kdkmp-laporan-mingguan kdkmp-notif-cek-ulang}"
NEW_PROJECT="${NEW_PROJECT:-${PROJECT:?isi NEW_PROJECT (atau PROJECT) = proyek tracker-kdkmp-api}}"
NEW_REGION="${NEW_REGION:-${REGION:-asia-southeast2}}"
NEW_SQL="${NEW_SQL:-${SQL_INSTANCE:-kdkmp-pg}}"
NEW_JOBS="${NEW_JOBS:-kdkmp-api-bersihkan-sesi kdkmp-api-kirim-email kdkmp-api-notif-cek-ulang kdkmp-api-laporan-mingguan kdkmp-api-retensi-log}"
API_SA="${API_SA:-kdkmp-api@$NEW_PROJECT.iam.gserviceaccount.com}"
NEW_SERVICE="${NEW_SERVICE:-kdkmp-api}"
RO_USER="${RO_USER:-kdkmp_etl_ro}"
PROXY_VER="${PROXY_VER:-v2.28.3}"
OLD_PORT=55431
NEW_PORT=55432
LAPORAN="${LAPORAN:-$HOME/kdkmp-migrasi-laporan}"
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

c() { printf '\033[1;34m== %s\033[0m\n' "$*"; }
ok() { printf '\033[32m✔ %s\033[0m\n' "$*"; }
die() { printf '\033[31m✘ %s\033[0m\n' "$*" >&2; exit 1; }
sec() { gcloud secrets versions access latest --secret "$2" --project "$1" 2>/dev/null; }
conn() { gcloud sql instances describe "$2" --project "$1" --format 'value(connectionName)'; }
ts() { TZ=Asia/Jakarta date +%Y%m%d-%H%M%S; }
urlenc() { node -e 'process.stdout.write(encodeURIComponent(require("fs").readFileSync(0,"utf8")))'; }

# simpan nilai dari stdin ke secret (versi baru hanya jika berbeda);
put_secret() { # proyek nama  < nilai
  local p="$1" n="$2" v
  v="$(cat)"
  [ -n "$v" ] || die "nilai untuk secret $n kosong"
  gcloud secrets describe "$n" --project "$p" >/dev/null 2>&1 ||
    gcloud secrets create "$n" --project "$p" --replication-policy automatic >/dev/null
  if [ "$(sec "$p" "$n" || true)" != "$v" ]; then
    printf '%s' "$v" | gcloud secrets versions add "$n" --project "$p" --data-file=- >/dev/null
    ok "secret $n diperbarui ($p)"
  else
    ok "secret $n sudah sama ($p)"
  fi
  gcloud secrets add-iam-policy-binding "$n" --project "$p" --member "serviceAccount:$API_SA" \
    --role roles/secretmanager.secretAccessor >/dev/null
}

# ---------- alat ----------
need_node() {
  local v
  v="$(node -v 2>/dev/null | sed 's/^v//; s/\..*//')"
  if [ "${v:-0}" -lt 24 ]; then
    c "Memasang Node 24 (nvm)"
    # shellcheck disable=SC1091
    . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
    nvm install 24.24.0 >/dev/null && nvm use 24.24.0 >/dev/null
  fi
  if [ ! -f "$REPO_DIR/dist/src/etl/cli.js" ]; then
    c "Build tracker-kdkmp-api"
    (cd "$REPO_DIR" && npm ci --no-audit --no-fund >/dev/null && npm run build >/dev/null)
  fi
}
PROXY=""
need_proxy() {
  PROXY="$(command -v cloud-sql-proxy || true)"
  if [ -z "$PROXY" ]; then
    PROXY="$HOME/.local/bin/cloud-sql-proxy"
    if [ ! -x "$PROXY" ]; then
      mkdir -p "$(dirname "$PROXY")"
      curl -fsSL -o "$PROXY" "https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/$PROXY_VER/cloud-sql-proxy.linux.amd64"
      chmod +x "$PROXY"
    fi
  fi
}
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT
start_proxy() { # proyek instance port
  "$PROXY" --port "$3" --quiet "$(conn "$1" "$2")" >/dev/null 2>&1 &
  PIDS+=("$!")
  for _ in $(seq 1 30); do (echo >"/dev/tcp/127.0.0.1/$3") 2>/dev/null && return 0; sleep 1; done
  die "cloud-sql-proxy ke $2 tidak siap"
}
# URL koneksi lewat proxy; kata sandi diambil dari Secret Manager di dalam fungsi
old_owner_url() { echo "postgres://$OLD_USER:$(sec "$OLD_PROJECT" kdkmp-db-pass | urlenc)@127.0.0.1:$OLD_PORT/$OLD_DB"; }
old_ro_url() { echo "postgres://$RO_USER:$(sec "$NEW_PROJECT" kdkmp-etl-ro-pass | urlenc)@127.0.0.1:$OLD_PORT/$OLD_DB"; }
new_url() { # kdkmp-database-url berformat postgres://user:pass@/db?host=/cloudsql/... → lewat proxy TCP
  sec "$NEW_PROJECT" kdkmp-database-url | node -e '
    const s = require("fs").readFileSync(0, "utf8").trim();
    if (!/^postgres(ql)?:\/\/[^@]+@[^/]*\/[^?]+/.test(s)) { console.error("format kdkmp-database-url tidak dikenali"); process.exit(1); }
    process.stdout.write(s.replace(/@[^/]*\//, "@127.0.0.1:" + process.argv[1] + "/").replace(/\?.*$/, ""));' "$NEW_PORT"
}

etl() { # perintah -> laporan
  local cmd="$1" f
  mkdir -p "$LAPORAN" && chmod 700 "$LAPORAN"
  f="$LAPORAN/$cmd-$(ts).md"
  c "ETL $cmd (laporan: $f)"
  local code=0
  (cd "$REPO_DIR" && SOURCE_DATABASE_URL="$(old_ro_url)" DATABASE_URL="$(new_url)" \
    AUTH_SALT="$(sec "$NEW_PROJECT" kdkmp-auth-salt)" IDX_KEY_SECRET="$(sec "$NEW_PROJECT" kdkmp-idx-key)" \
    node dist/src/etl/cli.js "$cmd" --report "$f") || code=$?
  chmod 600 "$f" 2>/dev/null || true
  [ "$code" -eq 0 ] && ok "ETL $cmd lulus" || printf '\033[31m✘ ETL %s: exit %s, lihat %s\033[0m\n' "$cmd" "$code" "$f"
  return "$code"
}
connect_both() { need_node; need_proxy; start_proxy "$OLD_PROJECT" "$OLD_SQL" "$OLD_PORT"; start_proxy "$NEW_PROJECT" "$NEW_SQL" "$NEW_PORT"; }
# Cloud Scheduler tidak tersedia di semua region (install.sh lama memakai asia-southeast1 sebagai cadangan)
sched_new() { # pause|resume nama
  local loc
  for loc in "$NEW_REGION" asia-southeast1; do
    gcloud scheduler jobs "$1" "$2" --project "$NEW_PROJECT" --location "$loc" >/dev/null 2>&1 && return 0
  done
  return 1
}
confirm() { read -r -p "$1 Ketik YA untuk lanjut: " a; [ "$a" = "YA" ] || die "dibatalkan"; }

# ---------- langkah ----------
cmd_cek() {
  c "Konfigurasi"
  printf '  lama: %s / %s (db %s), Cloud Run %s, bucket gs://%s\n  baru: %s / %s, SA %s\n' \
    "$OLD_PROJECT" "$OLD_SQL" "$OLD_DB" "$OLD_SERVICE" "$OLD_BUCKET" "$NEW_PROJECT" "$NEW_SQL" "$API_SA"
  gcloud sql instances describe "$OLD_SQL" --project "$OLD_PROJECT" --format 'value(state,databaseVersion)' >/dev/null || die "instance lama tidak terbaca"
  ok "Cloud SQL lama: $(conn "$OLD_PROJECT" "$OLD_SQL")"
  gcloud sql instances describe "$NEW_SQL" --project "$NEW_PROJECT" >/dev/null || die "instance baru belum ada (jalankan setup-gcp.sh)"
  ok "Cloud SQL baru: $(conn "$NEW_PROJECT" "$NEW_SQL")"
  sec "$OLD_PROJECT" kdkmp-db-pass >/dev/null || die "tidak bisa membaca secret kdkmp-db-pass di $OLD_PROJECT"
  ok "secret kdkmp-db-pass (lama) terbaca"
  sec "$NEW_PROJECT" kdkmp-database-url >/dev/null || die "secret kdkmp-database-url di $NEW_PROJECT belum diisi"
  ok "secret kdkmp-database-url (baru) terbaca"
  gcloud storage buckets describe "gs://$OLD_BUCKET" >/dev/null || die "bucket gs://$OLD_BUCKET tidak terbaca"
  ok "bucket lampiran gs://$OLD_BUCKET"
  need_node; need_proxy
  start_proxy "$OLD_PROJECT" "$OLD_SQL" "$OLD_PORT"
  psql "$(old_owner_url)" -Atc "SELECT 'gas_row: ' || count(*) FROM gas_row UNION ALL SELECT 'gas_file: ' || count(*) FROM gas_file UNION ALL SELECT 'gas_prop: ' || count(*) FROM gas_prop" |
    sed 's/^/  /'
  ok "DB lama terbaca. Lanjut: bash infra/migrasi-data.sh siapkan"
}

cmd_siapkan() {
  need_node; need_proxy
  start_proxy "$OLD_PROJECT" "$OLD_SQL" "$OLD_PORT"

  c "1. User read-only $RO_USER di DB lama (khusus ETL)"
  if ! sec "$NEW_PROJECT" kdkmp-etl-ro-pass >/dev/null; then
    openssl rand -base64 33 | tr -d '\n/+=' | put_secret "$NEW_PROJECT" kdkmp-etl-ro-pass
  fi
  local USERS
  USERS="$(gcloud sql users list --instance "$OLD_SQL" --project "$OLD_PROJECT" --format 'value(name)')"
  if grep -qx "$RO_USER" <<<"$USERS"; then
    sec "$NEW_PROJECT" kdkmp-etl-ro-pass | xargs -0 -I{} gcloud sql users set-password "$RO_USER" --instance "$OLD_SQL" --project "$OLD_PROJECT" --password={} >/dev/null
  else
    sec "$NEW_PROJECT" kdkmp-etl-ro-pass | xargs -0 -I{} gcloud sql users create "$RO_USER" --instance "$OLD_SQL" --project "$OLD_PROJECT" --password={} >/dev/null
  fi
  # CONNECT & USAGE skema public biasanya sudah dimiliki PUBLIC;
  psql "$(old_owner_url)" -q -c "GRANT USAGE ON SCHEMA public TO $RO_USER" 2>/dev/null || true
  psql "$(old_owner_url)" -v ON_ERROR_STOP=1 -q <<SQL
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM $RO_USER;
GRANT SELECT ON gas_book, gas_sheet, gas_row, gas_prop, gas_file, gas_folder TO $RO_USER;
ALTER ROLE $RO_USER SET default_transaction_read_only = on;
SQL
  ok "$RO_USER hanya bisa SELECT tabel gas_* (transaksi read-only)"

  c "2. Rahasia aplikasi lama → Secret Manager proyek baru (tidak ditampilkan)"
  psql "$(old_owner_url)" -Atc "SELECT v FROM gas_prop WHERE k = 'AUTH_SALT'" | tr -d '\n' | put_secret "$NEW_PROJECT" kdkmp-auth-salt
  local idx
  idx="$(psql "$(old_owner_url)" -Atc "SELECT v FROM gas_prop WHERE k = 'IDX_KEY_SECRET'" | tr -d '\n')"
  if [ -z "$idx" ]; then
    echo "  IDX_KEY_SECRET belum ada di aplikasi lama: dibuat baru (cache index di browser akan dimuat ulang sekali)"
    idx="$(openssl rand -hex 32)"
  fi
  printf '%s' "$idx" | put_secret "$NEW_PROJECT" kdkmp-idx-key
  unset idx
  sec "$OLD_PROJECT" kdkmp-file-key | put_secret "$NEW_PROJECT" kdkmp-file-key

  c "3. Izin bucket lampiran lama untuk API baru"
  gcloud storage buckets add-iam-policy-binding "gs://$OLD_BUCKET" --member "serviceAccount:$API_SA" \
    --role roles/storage.objectAdmin >/dev/null
  ok "$API_SA → gs://$OLD_BUCKET (objectAdmin)"
  cat <<MSG
Selesai. Pastikan Cloud Run kdkmp-api memakai GCS_BUCKET=$OLD_BUCKET (setup-gcp.sh), lalu deploy ulang
revisi agar secret terbaru terbaca. Lanjut: bash infra/migrasi-data.sh precheck
MSG
}

cmd_precheck() { connect_both; etl precheck; }

cmd_gladi() {
  connect_both
  echo "Gladi mengisi ULANG DB baru ($NEW_SQL) dari data lama. Aplikasi lama tetap berjalan."
  etl precheck || echo "  (temuan precheck dicatat; lanjut gladi)"
  etl run
  etl reconcile
}

freeze_old() {
  c "Bekukan aplikasi lama"
  gcloud run services update "$OLD_SERVICE" --project "$OLD_PROJECT" --region "$OLD_REGION" --ingress internal --quiet >/dev/null
  ok "Cloud Run $OLD_SERVICE: ingress internal (pengguna tidak bisa mengubah data)"
  local loc
  for j in $OLD_JOBS; do
    for loc in "$OLD_REGION" asia-southeast1; do
      gcloud scheduler jobs pause "$j" --project "$OLD_PROJECT" --location "$loc" >/dev/null 2>&1 && { ok "job lama $j dijeda"; break; }
    done
  done
  echo "  Menunggu 30 detik agar permintaan terakhir selesai tersimpan…"
  sleep "${FREEZE_WAIT:-30}"
}
unfreeze_old() {
  c "Buka lagi aplikasi lama"
  gcloud run services update "$OLD_SERVICE" --project "$OLD_PROJECT" --region "$OLD_REGION" --ingress all --quiet >/dev/null
  ok "Cloud Run $OLD_SERVICE: ingress all"
  local loc
  for j in $OLD_JOBS; do
    for loc in "$OLD_REGION" asia-southeast1; do
      gcloud scheduler jobs resume "$j" --project "$OLD_PROJECT" --location "$loc" >/dev/null 2>&1 && { ok "job lama $j aktif"; break; }
    done
  done
}

cmd_cutover() {
  confirm "Cutover: aplikasi lama DIBEKUKAN, DB baru diisi ulang dari data final."
  connect_both
  freeze_old
  c "Backup Cloud SQL lama"
  gcloud sql backups create --instance "$OLD_SQL" --project "$OLD_PROJECT" --description "sebelum-cutover-$(ts)" >/dev/null
  ok "backup on-demand dibuat"
  if ! etl precheck; then
    echo "Precheck memblokir cutover. Aplikasi lama dibuka lagi."
    unfreeze_old
    exit 1
  fi
  if ! etl run || ! etl reconcile; then
    echo "ETL/rekonsiliasi gagal. Aplikasi lama dibuka lagi; DB baru tidak dipakai."
    unfreeze_old
    exit 1
  fi
  c "Muat ulang API baru (cache dalam memori kosong, secret terbaru terbaca)"
  gcloud run services update "$NEW_SERVICE" --project "$NEW_PROJECT" --region "$NEW_REGION" \
    --update-env-vars "ETL_CUTOVER=$(ts)" --quiet >/dev/null && ok "revisi baru $NEW_SERVICE aktif"
  c "Aktifkan job terjadwal sistem baru"
  for j in $NEW_JOBS; do sched_new resume "$j" && ok "$j aktif" || echo "  (lewati $j: tidak ada)"; done
  cat <<MSG

Data sudah pindah. Langkah berikutnya (manual, lihat docs/MIGRASI_DATA.md §4.3):
  1. Uji asap di domain baru: login PIN & OTP, detail lokasi, simpan 1 PO uji, buka lampiran lama, laporan PPT.
  2. Umumkan alamat baru / arahkan DNS ke load balancer baru.
  3. Bila harus batal SEBELUM pengguna memakai sistem baru: bash infra/migrasi-data.sh rollback
MSG
}

cmd_rollback() {
  confirm "Rollback: aplikasi lama dibuka lagi dan job sistem baru dijeda. Data yang sudah masuk ke sistem baru TIDAK ikut kembali."
  for j in $NEW_JOBS; do sched_new pause "$j" && ok "$j dijeda" || true; done
  unfreeze_old
}

case "${1:-}" in
  cek) cmd_cek ;;
  siapkan) cmd_siapkan ;;
  precheck) cmd_precheck ;;
  gladi) cmd_gladi ;;
  cutover) cmd_cutover ;;
  rollback) cmd_rollback ;;
  *) sed -n '3,12p' "$0"; exit 2 ;;
esac
