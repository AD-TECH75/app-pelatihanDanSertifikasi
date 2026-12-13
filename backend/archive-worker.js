// archive-worker.js - Data Lifecycle & Automatic Archiving (Modul 14 & Modul 20)
require('dotenv').config();
const cron = require('node-cron');
const { mysqlPool, connectMongo } = require('./config/db');
const ArchivedPendaftaran = require('./models/ArchivedPendaftaran');

async function runArchiving() {
  console.log('--- Memulai Proses Pengarsipan Data Tahunan (Cold Storage) ---');
  await connectMongo();

  const connection = await mysqlPool.getConnection();
  try {
    // Mulai transaksi SQL agar proses pemindahan data bersifat atomik
    await connection.beginTransaction();

    // A. Ambil data dari MySQL yang usianya sudah lebih dari 2 tahun
    const [oldRecords] = await connection.query(
      `SELECT id, supabase_user_id, pelatihan_id, status_bayar, status_lulus, nilai_akhir, updated_at
       FROM pendaftaran_sync
       WHERE updated_at < DATE_SUB(NOW(), INTERVAL 2 YEAR)`
    );

    if (oldRecords.length === 0) {
      console.log('Tidak ada data pendaftaran lama (>2 tahun) yang perlu diarsipkan.');
      await connection.commit();
      return;
    }

    console.log(`Menemukan ${oldRecords.length} data lama. Memulai konversi ke MongoDB...`);

    // B. Pemetaan (Mapping) baris MySQL menjadi dokumen JSON MongoDB
    const archivePayloads = oldRecords.map((row) => ({
      original_mysql_id: row.id,
      user_id: row.supabase_user_id,
      pelatihan_id: row.pelatihan_id,
      status_bayar: row.status_bayar,
      status_lulus: row.status_lulus,
      nilai_akhir: parseFloat(row.nilai_akhir || 0),
      registered_at: row.updated_at
    }));

    // C. Bulk Insert ke MongoDB Cold Storage
    await ArchivedPendaftaran.insertMany(archivePayloads);
    console.log('Sukses menyalin data historis ke MongoDB Cold Storage.');

    // D. Hapus data asli dari MySQL untuk merampingkan database operasional
    const idsToDelete = oldRecords.map((row) => row.id);
    const placeholders = idsToDelete.map(() => '?').join(',');
    await connection.query(
      `DELETE FROM pendaftaran_sync WHERE id IN (${placeholders})`,
      idsToDelete
    );

    // Komit transaksi jika seluruh proses tanpa eror
    await connection.commit();
    console.log(`Sukses menghapus ${idsToDelete.length} data lama dari MySQL utama.`);
  } catch (error) {
    // Batalkan penghapusan di MySQL jika ada kegagalan
    await connection.rollback();
    console.error('PROSES PENGARSIPAN GAGAL: Terjadi galat sistem.', error);
  } finally {
    connection.release();
    console.log('--- Proses Pengarsipan Selesai ---');
  }
}

// Jalankan langsung jika dipanggil dengan flag --run-now
if (process.argv.includes('--run-now')) {
  runArchiving().then(() => process.exit(0));
} else {
  // Berjalan otomatis setiap Tanggal 1 jam 01:00 WIB
  cron.schedule('0 1 1 * *', runArchiving, { timezone: 'Asia/Jakarta' });
  console.log('[Archive Worker] Cron job terjadwal setiap tanggal 1 pukul 01:00 WIB.');
}
