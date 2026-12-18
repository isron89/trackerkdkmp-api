#!/usr/bin/env bash
# =============================================================================
#  Penyiapan GCP SEKALI per lingkungan (staging / prod) untuk tracker-kdkmp-api
#  dan tracker-kdkmp-web di belakang SATU domain (cookie sesi SameSite=Strict).
#
#  Topologi:
#    https://<DOMAIN>/            → Cloud Run kdkmp-web  (nginx, file statis Vue)
#    https://<DOMAIN>/api/*       → Cloud Run kdkmp-api  (Express 5)
#    https://<DOMAIN>/jobs/*      → Cloud Run kdkmp-api  (dipanggil Cloud Scheduler + OIDC)
#    https://<DOMAIN>/f/*         → Cloud Run kdkmp-api  (tautan lampiran lama, saat modul files diport)
#  Global External HTTPS Load Balancer + serverless NEG; Cloud Run hanya menerima
#  trafik dari LB (ingress internal-and-cloud-load-balancing).
#
#  Konfirmasi Org Policy korporat (Q-05): allUsers
#  invoker, IP publik Cloud SQL, region. jika allUsers denied, pakai IAP di LB.
# =============================================================================
set -euo pipefail

PROJECT="${PROJECT:?isi PROJECT}"
ENV="${ENV:-staging}"
REGION="${REGION:-asia-southeast2}"
DOMAIN="${DOMAIN:?isi DOMAIN, mis. tracker-staging.example.co.id}"
SQL_INSTANCE="${SQL_INSTANCE:-kdkmp-pg}"
SQL_TIER="${SQL_TIER:-db-custom-1-3840}"   # db-f1-micro tidak cocok
# Bucket lampiran: PAKAI bucket aplikasi lama (isi file tidak disalin), mis. <proyek-lama>-kdkmp-files
GCS_BUCKET="${GCS_BUCKET:?isi GCS_BUCKET = bucket lampiran aplikasi lama}"
GCS_PREFIX="${GCS_PREFIX:-files/}"
DB_NAME=kdkmp
DB_USER=kdkmp_app
REPO=kdkmp

gcloud config set project "$PROJECT"

echo "== 1. API & Artifact Registry"
gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com \
  artifactregistry.googleapis.com cloudscheduler.googleapis.com cloudbuild.googleapis.com compute.googleapis.com
gcloud artifacts repositories describe "$REPO" --location "$REGION" >/dev/null 2>&1 || \
  gcloud artifacts repositories create "$REPO" --repository-format docker --location "$REGION"

echo "== 2. Service account hak minimum"
for sa in kdkmp-api kdkmp-web kdkmp-scheduler; do
  gcloud iam service-accounts describe "$sa@$PROJECT.iam.gserviceaccount.com" >/dev/null 2>&1 || \
    gcloud iam service-accounts create "$sa"
done
API_SA="kdkmp-api@$PROJECT.iam.gserviceaccount.com"
SCHED_SA="kdkmp-scheduler@$PROJECT.iam.gserviceaccount.com"
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$API_SA" --role roles/cloudsql.client --condition=None >/dev/null

echo "== 3. Cloud SQL Postgres 16 (backup harian + PITR)"
gcloud sql instances describe "$SQL_INSTANCE" >/dev/null 2>&1 || \
  gcloud sql instances create "$SQL_INSTANCE" --database-version POSTGRES_16 --region "$REGION" \
    --tier "$SQL_TIER" --storage-auto-increase --backup-start-time 18:00 --enable-point-in-time-recovery \
    --database-flags timezone=Asia/Jakarta,max_connections=100
gcloud sql databases describe "$DB_NAME" --instance "$SQL_INSTANCE" >/dev/null 2>&1 || \
  gcloud sql databases create "$DB_NAME" --instance "$SQL_INSTANCE"
CONN="$PROJECT:$REGION:$SQL_INSTANCE"

echo "== 4. Secret Manager (isi nilainya manual, jangan lewat riwayat shell)"
for s in kdkmp-auth-salt kdkmp-idx-key kdkmp-file-key kdkmp-database-url kdkmp-smtp-pass; do
  gcloud secrets describe "$s" >/dev/null 2>&1 || gcloud secrets create "$s" --replication-policy automatic
  gcloud secrets add-iam-policy-binding "$s" --member "serviceAccount:$API_SA" --role roles/secretmanager.secretAccessor >/dev/null
done
cat <<MSG
   Isi secret:
   - kdkmp-auth-salt    : AUTH_SALT dari aplikasi lama (gas_prop) — WAJIB sama persis
   - kdkmp-idx-key      : IDX_KEY_SECRET dari aplikasi lama (gas_prop)
   - kdkmp-file-key     : FILE_KEY aplikasi lama (secret kdkmp-file-key) agar tautan /f/ lama tetap berlaku
   (ketiganya diisi otomatis oleh: bash infra/migrasi-data.sh siapkan)
   - kdkmp-database-url : postgres://$DB_USER:<pass>@/$DB_NAME?host=/cloudsql/$CONN
   - kdkmp-smtp-pass    : password relay SMTP korporat
   contoh: printf '%s' "<nilai>" | gcloud secrets versions add kdkmp-auth-salt --data-file=-
   Buat user DB: gcloud sql users create $DB_USER --instance $SQL_INSTANCE --password=<pass>
MSG

# API membaca & menulis lampiran di bucket lama
gcloud storage buckets add-iam-policy-binding "gs://$GCS_BUCKET" --member "serviceAccount:$API_SA" \
  --role roles/storage.objectAdmin >/dev/null

IMG_API="$REGION-docker.pkg.dev/$PROJECT/$REPO/kdkmp-api:bootstrap"
IMG_WEB="$REGION-docker.pkg.dev/$PROJECT/$REPO/kdkmp-web:bootstrap"
echo "== 5. Cloud Run API + Job migrasi (image awal: build & push dulu ke $IMG_API)"
COMMON_ENV="NODE_ENV=production,APP_ORIGIN=https://$DOMAIN,SMTP_HOST=${SMTP_HOST:-smtp.example.co.id},SMTP_PORT=${SMTP_PORT:-587},SMTP_SECURE=false,SMTP_USER=${SMTP_USER:-},MAIL_FROM=${MAIL_FROM:-Tracker KDKMP <no-reply@example.co.id>},GCS_BUCKET=$GCS_BUCKET,GCS_PREFIX=$GCS_PREFIX,JOB_OIDC_AUDIENCE=https://$DOMAIN/jobs,JOB_INVOKER_SA=$SCHED_SA,PIN_LEGACY_DUAL_WRITE=true"
gcloud run deploy kdkmp-api --region "$REGION" --image "$IMG_API" --service-account "$API_SA" \
  --ingress internal-and-cloud-load-balancing --allow-unauthenticated \
  --add-cloudsql-instances "$CONN" --cpu 1 --memory 1Gi --concurrency 80 \
  --min-instances 1 --max-instances 4 --timeout 300 --cpu-boost \
  --set-env-vars "$COMMON_ENV,DB_POOL_MAX=10" \
  --set-secrets "AUTH_SALT=kdkmp-auth-salt:latest,IDX_KEY_SECRET=kdkmp-idx-key:latest,FILE_KEY=kdkmp-file-key:latest,DATABASE_URL=kdkmp-database-url:latest,SMTP_PASS=kdkmp-smtp-pass:latest"
# max-instances × DB_POOL_MAX (4 × 10) + job migrasi harus < max_connections Cloud SQL (100)
gcloud run jobs deploy kdkmp-api-migrate --region "$REGION" --image "$IMG_API" --service-account "$API_SA" \
  --set-cloudsql-instances "$CONN" --command node --args dist/src/db/migrate.js \
  --set-secrets "DATABASE_URL=kdkmp-database-url:latest" --max-retries 0 --task-timeout 1800

# User admin pertama (sekali, setelah migrasi). Ganti email sesuai admin Pusat:
#   gcloud run jobs deploy kdkmp-api-seed-admin --region "$REGION" --image "$IMG_API" --service-account "$API_SA" \
#     --set-cloudsql-instances "$CONN" --command node --args dist/src/db/seed-admin.js \
#     --set-env-vars NODE_ENV=production,SEED_ADMIN_EMAIL=admin@example.co.id \
#     --set-secrets "DATABASE_URL=kdkmp-database-url:latest,AUTH_SALT=kdkmp-auth-salt:latest" --max-retries 0
#   gcloud run jobs execute kdkmp-api-seed-admin --region "$REGION" --wait

echo "== 6. Cloud Run Web"
gcloud run deploy kdkmp-web --region "$REGION" --image "$IMG_WEB" \
  --service-account "kdkmp-web@$PROJECT.iam.gserviceaccount.com" \
  --ingress internal-and-cloud-load-balancing --allow-unauthenticated \
  --cpu 1 --memory 256Mi --concurrency 200 --min-instances 1 --max-instances 3

echo "== 7. Load balancer HTTPS (satu domain)"
gcloud compute addresses describe kdkmp-ip --global >/dev/null 2>&1 || gcloud compute addresses create kdkmp-ip --global
for svc in kdkmp-api kdkmp-web; do
  gcloud compute network-endpoint-groups describe "$svc-neg" --region "$REGION" >/dev/null 2>&1 || \
    gcloud compute network-endpoint-groups create "$svc-neg" --region "$REGION" \
      --network-endpoint-type serverless --cloud-run-service "$svc"
  gcloud compute backend-services describe "$svc-be" --global >/dev/null 2>&1 || {
    gcloud compute backend-services create "$svc-be" --global --load-balancing-scheme EXTERNAL_MANAGED
    gcloud compute backend-services add-backend "$svc-be" --global \
      --network-endpoint-group "$svc-neg" --network-endpoint-group-region "$REGION"
  }
done
gcloud compute url-maps describe kdkmp-lb >/dev/null 2>&1 || {
  gcloud compute url-maps create kdkmp-lb --default-service kdkmp-web-be --global
  gcloud compute url-maps add-path-matcher kdkmp-lb --global --path-matcher-name kdkmp \
    --default-service kdkmp-web-be --new-hosts "$DOMAIN" \
    --backend-service-path-rules "/api/*=kdkmp-api-be,/jobs/*=kdkmp-api-be,/f/*=kdkmp-api-be"
}
gcloud compute ssl-certificates describe kdkmp-cert --global >/dev/null 2>&1 || \
  gcloud compute ssl-certificates create kdkmp-cert --domains "$DOMAIN" --global
gcloud compute target-https-proxies describe kdkmp-https >/dev/null 2>&1 || \
  gcloud compute target-https-proxies create kdkmp-https --url-map kdkmp-lb --ssl-certificates kdkmp-cert --global
gcloud compute forwarding-rules describe kdkmp-fr --global >/dev/null 2>&1 || \
  gcloud compute forwarding-rules create kdkmp-fr --global --load-balancing-scheme EXTERNAL_MANAGED \
    --address kdkmp-ip --target-https-proxy kdkmp-https --ports 443
echo "   Arahkan DNS A $DOMAIN → $(gcloud compute addresses describe kdkmp-ip --global --format='value(address)')"

echo "== 8. Cloud Scheduler (OIDC, zona Asia/Jakarta)"
# Nama berawalan kdkmp-api- agar tidak bentrok dengan job aplikasi lama (kdkmp-notif-cek-ulang, dst.)
# bila dipasang di proyek yang sama. Job lama dijeda oleh: bash infra/migrasi-data.sh cutover
# Cloud Scheduler tidak ada di semua region; bila $REGION tidak didukung, isi SCHED_REGION (mis. asia-southeast1)
SCHED_REGION="${SCHED_REGION:-$REGION}"
sched() { # nama jadwal path
  gcloud scheduler jobs describe "$1" --location "$SCHED_REGION" >/dev/null 2>&1 && return 0
  gcloud scheduler jobs create http "$1" --location "$SCHED_REGION" --schedule "$2" --time-zone Asia/Jakarta \
    --http-method POST --uri "https://$DOMAIN/jobs/$3" \
    --oidc-service-account-email "$SCHED_SA" --oidc-token-audience "https://$DOMAIN/jobs"
  # dibuat dalam keadaan jeda: diaktifkan saat cutover (infra/migrasi-data.sh cutover)
  gcloud scheduler jobs pause "$1" --location "$SCHED_REGION" >/dev/null
}
sched kdkmp-api-bersihkan-sesi '15 * * * *' bersihkan-sesi
sched kdkmp-api-kirim-email   '* * * * *'  kirim-email
sched kdkmp-api-notif-cek-ulang  '0 7 * * *'  notif-cek-ulang   # aturan harian/mingguan dibaca dari Config CEK_ULANG_EMAIL
sched kdkmp-api-laporan-mingguan '0 7 * * 1'  laporan-mingguan  # dikirim ke Config EMAIL_LAPORAN jika diisi
sched kdkmp-api-retensi-log      '0 2 * * *'  retensi-log       # Config RETENSI_LOG_BULAN (0 = nonaktif)
echo "Selesai. Deploy berikutnya lewat cloudbuild.yaml di masing-masing repo."
