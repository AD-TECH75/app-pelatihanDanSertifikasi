// routes/admin.js (Modul 16 & Modul 8)
const express = require('express');
const router = express.Router();
const { mysqlPool, supabase } = require('../config/db');

module.exports = function createAdminRouter(redis) {
  // 0. Ambil daftar semua pelatihan untuk dropdown di Dashboard Web Admin
  router.get('/admin/pelatihan', async (req, res) => {
    try {
      const [rows] = await mysqlPool.query(
        'SELECT id, judul, kuota_maksimal, kuota_sisa, tanggal_mulai FROM pelatihan ORDER BY id ASC'
      );
      res.json({ success: true, data: rows });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 1. Ambil daftar peserta berdasarkan ID Pelatihan (Modul 16)
  router.get('/admin/pelatihan/:id/peserta', async (req, res) => {
    const kelasId = req.params.id;
    try {
      const queryStr = `
        SELECT
          p.id AS pendaftaran_id,
          p.supabase_user_id,
          p.nama_peserta,
          p.email_peserta,
          p.status_bayar,
          p.status_lulus,
          p.nilai_akhir,
          k.judul AS judul_pelatihan
        FROM pendaftaran_sync p
        JOIN pelatihan k ON p.pelatihan_id = k.id
        WHERE p.pelatihan_id = ?
        ORDER BY p.created_at DESC
      `;
      const [rows] = await mysqlPool.query(queryStr, [kelasId]);
      res.json({ success: true, data: rows });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 2. Aksi Admin: Berikan Nilai dan Trigger Kelulusan -> Redis Queue (Modul 16)
  router.post('/admin/kelulusan/proses', async (req, res) => {
    const {
      pendaftaran_id,
      supabase_user_id,
      mysql_pelatihan_id,
      judul_pelatihan,
      nama_peserta,
      email_peserta,
      nilai_akhir
    } = req.body;

    if (!pendaftaran_id || nilai_akhir === undefined || nilai_akhir < 0 || nilai_akhir > 100) {
      return res.status(400).json({
        success: false,
        message: 'Data pendaftaran_id dan nilai_akhir (0-100) wajib diisi.'
      });
    }

    try {
      // A. Update status kelulusan dan nilai di database MySQL
      await mysqlPool.query(
        "UPDATE pendaftaran_sync SET status_lulus = 'lulus', nilai_akhir = ? WHERE id = ?",
        [nilai_akhir, pendaftaran_id]
      );

      // Sinkronkan balik ke Supabase jika kredensial tersedia
      if (supabase) {
        const { error: supaErr } = await supabase
          .from('pendaftaran')
          .update({ status_lulus: 'lulus', nilai_akhir })
          .eq('id', pendaftaran_id);
        if (supaErr) {
          console.warn('[Admin] Gagal sync status kelulusan ke Supabase:', supaErr.message);
        }
      }

      // B. Siapkan payload data untuk dikirim ke Background Worker pembuat PDF
      const payloadJob = {
        pendaftaran_id,
        user_id: supabase_user_id,
        mysql_pelatihan_id,
        pelatihan_title: judul_pelatihan,
        user_name: nama_peserta,
        user_email: email_peserta
      };

      // C. Dorong data ke dalam Antrean Redis (RPUSH)
      await redis.rpush('queue:generate_certificate', JSON.stringify(payloadJob));

      res.json({
        success: true,
        message: `Status berhasil diubah menjadi Lulus. Sertifikat untuk ${nama_peserta} masuk antrean cetak!`
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 3. Lihat daftar failed_jobs untuk monitoring DLQ (Modul 8)
  router.get('/admin/failed-jobs', async (req, res) => {
    try {
      const [rows] = await mysqlPool.query(
        'SELECT id, payload, error_message, failed_at FROM failed_jobs ORDER BY failed_at DESC LIMIT 50'
      );
      res.json({ success: true, data: rows });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 4. Retry manual job yang gagal dari failed_jobs (Modul 8)
  router.post('/admin/failed-jobs/:id/retry', async (req, res) => {
    try {
      const [rows] = await mysqlPool.query('SELECT * FROM failed_jobs WHERE id = ?', [req.params.id]);
      if (rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Failed job tidak ditemukan.' });
      }
      await redis.rpush('queue:generate_certificate', rows[0].payload);
      await mysqlPool.query('DELETE FROM failed_jobs WHERE id = ?', [req.params.id]);
      res.json({ success: true, message: 'Job berhasil dikirim ulang ke antrean Redis.' });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  return router;
};
