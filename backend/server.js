// server.js - Backend API Web & Integrasi Supabase (Modul 2, 7, 10, 13, 16, 18)
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const { mysqlPool, createRedisClient, connectMongo, supabase, s3 } = require('./config/db');
const createAdminRouter = require('./routes/admin');
const createVerifyRouter = require('./routes/verify');

const app = express();
const redis = createRedisClient();

app.use(express.json());

// ==========================================================
// MODUL 7: Pengamanan API Cordova & Web dengan CORS
// ==========================================================
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:5500,http://127.0.0.1:5500,http://localhost:8080,file://,capacitor://localhost')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: function (origin, callback) {
      // Izinkan request tanpa origin (misal: Webhook server-to-server, Postman, Cordova file:// null origin)
      if (!origin || origin === 'null' || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} tidak diizinkan oleh kebijakan CORS.`));
    },
    credentials: true
  })
);

// Healthcheck
app.get('/api/health', (req, res) => {
  res.json({ success: true, service: 'sertifikasi-backend-api', timestamp: new Date().toISOString() });
});

// ==========================================================
// MODUL 2: 1. Endpoint Menampilkan Katalog ke Mobile Cordova
// ==========================================================
app.get('/api/pelatihan', async (req, res) => {
  try {
    const [rows] = await mysqlPool.query(
      'SELECT id, judul, deskripsi, kuota_sisa, tanggal_mulai FROM pelatihan WHERE kuota_sisa > 0 ORDER BY tanggal_mulai ASC'
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==========================================================
// MODUL 2 & 7: 2. Webhook dari Supabase ketika Pendaftaran Terjadi
// ==========================================================
app.post('/api/webhook/pendaftaran', async (req, res) => {
  // Validasi Signature / Secret Token Header (Modul 7)
  const secretToken = req.headers['x-webhook-secret'];
  if (process.env.WEBHOOK_SECRET_KEY && secretToken !== process.env.WEBHOOK_SECRET_KEY) {
    return res.status(401).json({ success: false, error: 'Unauthorized Access' });
  }

  const { record } = req.body; // Payload standar Supabase Database Webhook
  if (!record || !record.pelatihan_id) {
    return res.status(400).json({ success: false, error: 'Payload webhook tidak valid (record.pelatihan_id kosong).' });
  }

  const connection = await mysqlPool.getConnection();
  try {
    await connection.beginTransaction();

    // Kurangi kuota di MySQL secara transaksional
    const [updateResult] = await connection.query(
      'UPDATE pelatihan SET kuota_sisa = kuota_sisa - 1 WHERE id = ? AND kuota_sisa > 0',
      [record.pelatihan_id]
    );

    if (updateResult.affectedRows === 0) {
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: 'Kuota pelatihan sudah habis atau pelatihan tidak ditemukan.'
      });
    }

    // Sinkronkan juga ke tabel pendaftaran_sync agar muncul di Web Admin (Modul 16)
    if (record.id && record.user_id) {
      await connection.query(
        `INSERT INTO pendaftaran_sync (id, supabase_user_id, pelatihan_id, status_bayar, status_lulus, nilai_akhir)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           status_bayar = VALUES(status_bayar),
           status_lulus = VALUES(status_lulus),
           nilai_akhir = VALUES(nilai_akhir)`,
        [
          record.id,
          record.user_id,
          record.pelatihan_id,
          record.status_bayar || 'pending',
          record.status_lulus || 'belum_mulai',
          record.nilai_akhir || 0
        ]
      );
    }

    await connection.commit();
    res.json({ success: true, message: 'Kuota berhasil diperbarui & pendaftaran disinkronkan di MySQL' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, error: error.message });
  } finally {
    connection.release();
  }
});

// ==========================================================
// MODUL 2: 3. Endpoint Kelulusan Admin (Langsung ke Redis Queue)
// ==========================================================
app.post('/api/admin/kelulusan', async (req, res) => {
  const { pendaftaran_id, user_name, user_email, pelatihan_title, mysql_pelatihan_id } = req.body;
  try {
    const payload = { pendaftaran_id, user_name, user_email, pelatihan_title, mysql_pelatihan_id };
    await redis.rpush('queue:generate_certificate', JSON.stringify(payload));
    res.json({
      success: true,
      message: 'Peserta lulus! Sertifikat sedang diproses di antrean background.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==========================================================
// MODUL 13: Secure Asset Access (Presigned URL 15 Menit: Supabase Storage / S3 / Local)
// ==========================================================
app.get('/api/sertifikat/download/:cert_number', async (req, res) => {
  const certNumber = req.params.cert_number;
  const year = new Date().getFullYear();
  const storageDriver = (process.env.STORAGE_DRIVER || 'supabase').toLowerCase();

  // Mode Supabase Storage (Signed URL kedaluwarsa 15 menit / 900 detik)
  if (storageDriver === 'supabase') {
    if (!supabase) {
      return res.status(500).json({ success: false, message: 'Supabase belum dikonfigurasi.' });
    }
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'sertifikat-pdf';
    const filePath = `pdf/${year}/${certNumber}.pdf`;
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(filePath, 900);
    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
    if (req.query.format === 'json') {
      return res.json({ success: true, download_url: data.signedUrl, expires_in_seconds: 900 });
    }
    return res.redirect(data.signedUrl);
  }

  // Mode local storage (fallback pengembangan tanpa cloud storage)
  if (storageDriver === 'local') {
    const localPath = path.join(__dirname, 'storage', 'pdfs', `${certNumber}.pdf`);
    if (!fs.existsSync(localPath)) {
      return res.status(404).json({ success: false, message: 'File PDF sertifikat tidak ditemukan di storage lokal.' });
    }
    return res.download(localPath, `${certNumber}.pdf`);
  }

  // Mode AWS S3 Presigned URL
  const params = {
    Bucket: process.env.S3_BUCKET_NAME || 'my-sertifikat-bucket',
    Key: `pdf/${year}/${certNumber}.pdf`,
    Expires: 900 // URL otomatis hangus dalam 15 menit (900 detik)
  };

  try {
    const url = await s3.getSignedUrlPromise('getObject', params);
    res.json({ success: true, download_url: url, expires_in_seconds: 900 });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Mount Routers (Modul 16 & Modul 18)
app.use('/api', createAdminRouter(redis));
app.use('/api', createVerifyRouter(redis));

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  try {
    await connectMongo();
  } catch (err) {
    console.warn('[Startup] MongoDB belum terhubung (endpoint verifikasi butuh MongoDB):', err.message);
  }
  app.listen(PORT, () => {
    console.log(`Backend API berjalan pada port ${PORT}`);
  });
}

startServer();
