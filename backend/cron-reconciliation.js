// cron-reconciliation.js - Sistem Rekonsiliasi Data Otomatis (Modul 9)
require('dotenv').config();
const cron = require('node-cron');
const { mysqlPool, supabase } = require('./config/db');

async function runReconciliation() {
  if (!supabase) {
    console.error('[Reconciliation] Supabase belum dikonfigurasi di .env. Proses dibatalkan.');
    return;
  }

  console.log('[Reconciliation] Memulai proses rekonsiliasi data Supabase <-> MySQL...');
  try {
    // 1. Ambil semua pelatihan dari MySQL
    const [kelasMySQL] = await mysqlPool.query('SELECT id, judul, kuota_maksimal, kuota_sisa FROM pelatihan');

    for (const kelas of kelasMySQL) {
      // 2. Hitung jumlah pendaftar asli di Supabase yang status bayarnya 'lunas'
      const { count, error } = await supabase
        .from('pendaftaran')
        .select('*', { count: 'exact', head: true })
        .eq('pelatihan_id', kelas.id)
        .eq('status_bayar', 'lunas');

      if (error) {
        console.error(`[Reconciliation] Gagal query Supabase untuk pelatihan ID ${kelas.id}:`, error.message);
        continue;
      }

      const kuotaSisaSeharusnya = Math.max(0, kelas.kuota_maksimal - (count || 0));

      // 3. Perbarui MySQL jika terjadi selisih angka akibat webhook yang sempat gagal
      if (kuotaSisaSeharusnya !== kelas.kuota_sisa) {
        await mysqlPool.query(
          'UPDATE pelatihan SET kuota_sisa = ? WHERE id = ?',
          [kuotaSisaSeharusnya, kelas.id]
        );
        console.log(
          `[Reconciliation] Pelatihan #${kelas.id} (${kelas.judul}): kuota_sisa diperbaiki ${kelas.kuota_sisa} -> ${kuotaSisaSeharusnya}`
        );
      }
    }
    console.log('[Reconciliation] Rekonsiliasi data selesai. Database sinkron kembali!');
  } catch (err) {
    console.error('[Reconciliation] Terjadi kesalahan:', err);
  }
}

// Jalankan langsung jika dipanggil dengan flag --run-now
if (process.argv.includes('--run-now')) {
  runReconciliation().then(() => process.exit(0));
} else {
  // Berjalan otomatis setiap hari pukul 02:00 WIB
  cron.schedule('0 2 * * *', runReconciliation, { timezone: 'Asia/Jakarta' });
  console.log('[Reconciliation] Cron job terjadwal setiap hari pukul 02:00 WIB.');
}
