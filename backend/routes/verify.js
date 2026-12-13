// routes/verify.js (Modul 10 & Modul 18 - Public Verification + Audit Trail + Redis Rate Limiting)
const express = require('express');
const router = express.Router();
const Certificate = require('../models/Certificate');
const VerificationLog = require('../models/VerificationLog');

const MAX_FAILED_PER_MINUTE = 10;

module.exports = function createVerifyRouter(redis) {
  // Endpoint Publik untuk Cek Token via QR Code
  router.get('/public/verify/:token', async (req, res) => {
    const { token } = req.params;

    // Ambil metadata dari client untuk kebutuhan audit log
    const clientIp =
      (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const userAgent = req.headers['user-agent'] || 'Unknown';
    const referrer = req.headers['referer'] || 'Direct Scan';

    const rateLimitKey = `ratelimit:verify_fail:${clientIp}`;

    try {
      // Cek Redis Rate Limiting (Modul 10: blokir IP jika >10 NOT_FOUND dalam 1 menit)
      const currentFails = Number((await redis.get(rateLimitKey)) || 0);
      if (currentFails >= MAX_FAILED_PER_MINUTE) {
        await VerificationLog.create({
          certificate_id: null,
          certificate_number: 'RATE_LIMITED',
          checked_by: { ip_address: clientIp, user_agent: userAgent, referrer },
          status: 'BLOCKED'
        });
        return res.status(429).json({
          success: false,
          message: 'Terlalu banyak percobaan verifikasi gagal. IP Anda diblokir sementara (1 menit).'
        });
      }

      // Cari sertifikat di MongoDB berdasarkan token unik
      const cert = await Certificate.findOne({ verification_token: token });

      if (!cert) {
        // Increment counter kegagalan di Redis dengan TTL 60 detik
        const failCount = await redis.incr(rateLimitKey);
        if (failCount === 1) {
          await redis.expire(rateLimitKey, 60);
        }

        // Catat log kegagalan (Indikasi token palsu / brute force)
        await VerificationLog.create({
          certificate_id: null,
          certificate_number: 'UNKNOWN',
          checked_by: { ip_address: clientIp, user_agent: userAgent, referrer },
          status: 'NOT_FOUND'
        });

        return res.status(404).json({
          success: false,
          message: 'Sertifikat TIDAK DITEMUKAN. Waspada terhadap potensi pemalsuan!'
        });
      }

      // Catat log sukses (Audit Trail)
      await VerificationLog.create({
        certificate_id: cert._id,
        certificate_number: cert.certificate_number,
        checked_by: { ip_address: clientIp, user_agent: userAgent, referrer },
        status: 'SUCCESS'
      });

      // Kembalikan data sertifikat yang valid
      res.json({
        success: true,
        message: 'Sertifikat Valid & Terverifikasi Resmi.',
        data: {
          certificate_number: cert.certificate_number,
          recipient_name: cert.recipient.name,
          course_title: cert.course.title,
          issued_at: cert.issued_at,
          download_url: cert.download_url
        }
      });
    } catch (error) {
      console.error('[Verify] Error:', error);
      res.status(500).json({
        success: false,
        message: 'Terjadi kesalahan sistem internal.'
      });
    }
  });

  return router;
};
