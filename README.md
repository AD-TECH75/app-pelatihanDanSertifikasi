# Sistem Pendaftaran Pelatihan & Sertifikasi Multi-Database (Modul 1–20)

Proyek ini mengimplementasikan seluruh rangkaian **MODUL 1 hingga MODUL 20** secara terpisah antara **Backend**, **Frontend Web**, dan **Frontend Mobile (Apache Cordova)**.

## Struktur Folder

```text
C:\anonymous\setifikasi\sertifikasi-app\
├── backend/                     # Node.js Express API, PDF Worker, Cron, Docker, SQL
│   ├── config/db.js             # Koneksi MySQL, Redis, Supabase, MongoDB, AWS S3
│   ├── models/                  # Mongoose schemas (Certificate, VerificationLog, ArchivedPendaftaran)
│   ├── routes/
│   │   ├── admin.js             # Modul 16 & 8: API Admin kelulusan & DLQ failed_jobs
│   │   └── verify.js            # Modul 10 & 18: API Publik verifikasi QR + Audit Trail + Redis Rate Limit
│   ├── sql/
│   │   ├── supabase_init.sql    # Modul 1: Skema PostgreSQL Supabase + RLS
│   │   └── mysql_init.sql       # Modul 1, 8, 16, 20: Skema MySQL + Seed data
│   ├── server.js                # Modul 2, 7, 13: API Server, CORS, Webhook Secret, S3 Presigned URL
│   ├── worker.js                # Modul 3 & 8: Background Worker PDF + QR Code + DLQ
│   ├── cron-reconciliation.js   # Modul 9: Rekonsiliasi harian Supabase <-> MySQL (02:00 WIB)
│   ├── archive-worker.js        # Modul 14 & 20: Pengarsipan otomatis >2 tahun ke MongoDB
│   ├── Dockerfile               # Modul 6
│   ├── docker-compose.yml       # Modul 6
│   ├── .env                     # File environment (ISI KREDENSIAL ANDA DI SINI)
│   └── .env.example
├── frontend-web/                # Web Admin & Halaman Verifikasi Publik
│   ├── admin.html               # Modul 17: Dashboard kelulusan & cetak sertifikat + DLQ
│   └── verify.html              # Modul 19: Halaman publik verifikasi QR sertifikat
└── frontend-mobile/             # Apache Cordova Mobile App (Offline-First)
    ├── config.xml               # Modul 4
    ├── package.json             # Modul 4 & 15
    └── www/
        ├── index.html           # Modul 4 & 15
        ├── css/index.css
        └── js/
            ├── db.js            # Modul 15: SQLite native + index idx_status_sync
            ├── offline-logic.js # Modul 12 & 15: Cache, antrean offline, notifikasi lokal, badge
            └── index.js         # Modul 4, 12, 15: Supabase client, sync otomatis & conflict resolution
```

## Hal yang Perlu Anda Isi / Konfigurasi

### 1. File `backend/.env`
- `SUPABASE_URL` — URL project Supabase Anda (misal `https://xxxx.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` — Service Role Key dari Dashboard Supabase (**Settings → API**)
- `WEBHOOK_SECRET_KEY` — Buat string acak yang kuat (harus sama dengan header `x-webhook-secret` di Webhook Supabase)
- `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` — Sesuaikan jika tidak menggunakan Docker Compose default (`root` / `rootpassword`)
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_NAME`, `AWS_REGION` — Isi jika ingin mengunggah PDF ke AWS S3 (lalu ubah `STORAGE_DRIVER=s3`). Default `STORAGE_DRIVER=local` agar bisa langsung diuji tanpa akun AWS.

### 2. File `frontend-mobile/www/js/index.js`
- `SUPABASE_URL` — URL project Supabase Anda
- `SUPABASE_ANON_KEY` — Anon Public Key dari Dashboard Supabase (**Settings → API**)
- `BACKEND_URL` — Alamat IP/URL server backend Anda (misal `http://192.168.1.100:3000` saat dijalankan di HP Android)

### 3. Setup Supabase (Modul 1 & 5)
1. Buka **Supabase Dashboard → SQL Editor**, jalankan isi file `backend/sql/supabase_init.sql`.
2. Buka **Database → Webhooks → Create Webhook**:
   - Name: `sync_to_mysql_pendaftaran`
   - Table: `pendaftaran`, Event: `INSERT`
   - HTTP Method: `POST`
   - URL: `http://<IP-ATAU-DOMAIN-BACKEND>:3000/api/webhook/pendaftaran`
   - HTTP Header: tambahkan `x-webhook-secret` dengan nilai yang sama seperti `WEBHOOK_SECRET_KEY` di `backend/.env`.

## Cara Menjalankan

### Opsi A: Menggunakan Docker Compose (Modul 6 - Disarankan)
```bash
cd C:\anonymous\setifikasi\sertifikasi-app\backend
docker compose up -d --build
```

### Opsi B: Menjalankan Manual (Lokal)
Pastikan MySQL, MongoDB, dan Redis sudah berjalan, lalu import `backend/sql/mysql_init.sql` ke MySQL:
```bash
cd C:\anonymous\setifikasi\sertifikasi-app\backend
npm start            # Menjalankan Express API di port 3000
npm run worker       # Menjalankan Background Worker PDF (terminal terpisah)
npm run reconcile    # Menjalankan Cron Rekonsiliasi (atau npm run reconcile:now)
npm run archive      # Menjalankan Cron Archiving (atau npm run archive:now)
```

### Membuka Frontend Web
Buka `frontend-web/admin.html` atau `frontend-web/verify.html` menggunakan Live Server / static server (misal port `5500`):
```bash
npx serve C:\anonymous\setifikasi\sertifikasi-app\frontend-web -l 5500
```

### Build Aplikasi Mobile Cordova (Modul 4 & 15)
```bash
cd C:\anonymous\setifikasi\sertifikasi-app\frontend-mobile
cordova platform add android
cordova plugin add cordova-plugin-sqlite-storage cordova-plugin-network-information cordova-plugin-local-notification cordova-plugin-file-opener2
cordova build android
```
