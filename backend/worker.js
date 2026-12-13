// worker.js - Background Worker Pembuat Sertifikat PDF (Modul 3 & Modul 8 DLQ)
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const puppeteer = require('puppeteer');
const { mysqlPool, createRedisClient, connectMongo, supabase, s3 } = require('./config/db');
const Certificate = require('./models/Certificate');

const redis = createRedisClient();

async function uploadCertificatePdf(certNumber, pdfBuffer) {
  const year = new Date().getFullYear();
  const storageDriver = (process.env.STORAGE_DRIVER || 'supabase').toLowerCase();
  const apiBase = process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 3000}`;

  // Mode Supabase Storage (Alternatif gratis & mendukung Private Bucket + Signed URL 15 menit)
  if (storageDriver === 'supabase') {
    if (!supabase) throw new Error('Supabase client belum dikonfigurasi di .env');
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'sertifikat-pdf';
    const filePath = `pdf/${year}/${certNumber}.pdf`;

    const { error } = await supabase.storage
      .from(bucket)
      .upload(filePath, pdfBuffer, { contentType: 'application/pdf', upsert: true });

    if (error) throw new Error(`Gagal upload ke Supabase Storage: ${error.message}`);

    return {
      key: filePath,
      location: `${apiBase}/api/sertifikat/download/${certNumber}`
    };
  }

  // Mode local untuk pengujian tanpa cloud storage
  if (storageDriver === 'local') {
    const outDir = path.join(__dirname, 'storage', 'pdfs');
    fs.mkdirSync(outDir, { recursive: true });
    const filePath = path.join(outDir, `${certNumber}.pdf`);
    fs.writeFileSync(filePath, pdfBuffer);
    return {
      key: `local/${certNumber}.pdf`,
      location: `${apiBase}/api/sertifikat/download/${certNumber}`
    };
  }

  // Mode AWS S3 (Modul 3 & 13)
  const s3Key = `pdf/${year}/${certNumber}.pdf`;
  const s3Param = {
    Bucket: process.env.S3_BUCKET_NAME,
    Key: s3Key,
    Body: pdfBuffer,
    ContentType: 'application/pdf'
  };
  const uploadResult = await s3.upload(s3Param).promise();
  return {
    key: s3Key,
    location: uploadResult.Location
  };
}

async function processQueue() {
  await connectMongo();
  console.log('[Worker] Aktif mendengarkan antrean queue:generate_certificate...');

  while (true) {
    let rawData = null;
    let job = null;
    try {
      // BLPOP mem-block proses sampai ada data masuk di antrean Redis
      const [, data] = await redis.blpop('queue:generate_certificate', 0);
      rawData = data;
      job = JSON.parse(data);
      console.log(`[Worker] Memproses sertifikat untuk: ${job.user_name}`);

      const year = new Date().getFullYear();
      const token = 'v1_' + Math.random().toString(36).substring(2, 15);
      const certNumber = `CERT-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
      const verifyBaseUrl = process.env.VERIFY_BASE_URL || 'http://localhost:5500/verify.html';
      const verifyUrl = `${verifyBaseUrl}?token=${token}`;

      // 1. Generate QR Code
      const qrCodeDataUrl = await QRCode.toDataURL(verifyUrl);

      // 2. Render HTML ke PDF via Puppeteer
      const launchOptions = {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      };
      if (process.env.PUPPETEER_EXECUTABLE_PATH) {
        launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
      }

      const browser = await puppeteer.launch(launchOptions);
      const page = await browser.newPage();
      const htmlContent = `
        <html>
          <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px; border: 10px solid #787878;">
            <h1 style="letter-spacing: 2px;">SERTIFIKAT KELULUSAN</h1>
            <p>Diberikan kepada:</p>
            <h2 style="font-size: 32px; color: #1f2937;">${job.user_name}</h2>
            <p>Atas kelulusannya pada kelas <strong>${job.pelatihan_title}</strong></p>
            <br /><br />
            <img src="${qrCodeDataUrl}" width="150" />
            <p style="font-size: 12px; color: #555;">Scan untuk verifikasi keaslian: ${certNumber}</p>
          </body>
        </html>
      `;

      await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
      const pdfBuffer = await page.pdf({ format: 'A4', landscape: true, printBackground: true });
      await browser.close();

      // 3. Upload ke Cloud Storage (S3) atau Local Storage
      const uploadResult = await uploadCertificatePdf(certNumber, pdfBuffer);

      // 4. Simpan Metadata ke MongoDB
      await Certificate.create({
        certificate_number: certNumber,
        verification_token: token,
        pendaftaran_id: job.pendaftaran_id,
        recipient: { name: job.user_name, email: job.user_email },
        course: {
          title: job.pelatihan_title,
          mysql_pelatihan_id: job.mysql_pelatihan_id
        },
        s3_key: uploadResult.key,
        download_url: uploadResult.location
      });

      console.log(`[Worker] Sertifikat ${certNumber} sukses dibuat! Token: ${token}`);
    } catch (err) {
      console.error('[Worker] Gagal memproses antrean sertifikat:', err);

      // MODUL 8: Dead Letter Queue (DLQ) ke Redis & tabel failed_jobs MySQL
      if (rawData) {
        try {
          await redis.rpush('queue:failed_certificates', rawData);
          await mysqlPool.query(
            'INSERT INTO failed_jobs (payload, error_message) VALUES (?, ?)',
            [rawData, err.message || String(err)]
          );
          console.log('[Worker] Job gagal dicatat ke Redis DLQ & MySQL failed_jobs.');
        } catch (dlqErr) {
          console.error('[Worker] Gagal menyimpan ke DLQ:', dlqErr.message);
        }
      }
    }
  }
}

processQueue().catch((err) => {
  console.error('[Worker] Fatal error:', err);
  process.exit(1);
});
