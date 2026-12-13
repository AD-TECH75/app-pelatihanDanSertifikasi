// www/js/db.js - Setup Inisialisasi Database SQLite Native Cordova (Modul 15)
// Dilengkapi fallback localStorage jika dijalankan di browser desktop untuk preview.

let db = null;
let useLocalFallback = false;

function initDatabase() {
  return new Promise((resolve, reject) => {
    if (window.sqlitePlugin && typeof window.sqlitePlugin.openDatabase === 'function') {
      db = window.sqlitePlugin.openDatabase(
        { name: 'sertifikasi.db', location: 'default' },
        function () {
          console.log('Database SQLite Berhasil Dibuka.');
          createTables().then(resolve).catch(reject);
        },
        function (err) {
          console.error('Gagal membuka database SQLite:', err);
          reject(err);
        }
      );
    } else {
      console.warn('cordova-plugin-sqlite-storage tidak terdeteksi (mode browser). Menggunakan fallback localStorage.');
      useLocalFallback = true;
      resolve();
    }
  });
}

// Fungsi membuat skema tabel & index (Modul 15 Langkah 2 & 7)
function createTables() {
  return new Promise((resolve, reject) => {
    db.transaction(
      function (tx) {
        // 1. Tabel Cache Katalog Pelatihan (Data dari MySQL)
        tx.executeSql(`
          CREATE TABLE IF NOT EXISTS cache_pelatihan (
            id INTEGER PRIMARY KEY,
            judul TEXT NOT NULL,
            deskripsi TEXT,
            kuota_sisa INTEGER,
            tanggal_mulai TEXT
          )
        `);

        // 2. Tabel Antrean Pendaftaran Offline (Data yang akan dikirim ke Supabase)
        tx.executeSql(`
          CREATE TABLE IF NOT EXISTS offline_pendaftaran (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            pelatihan_id INTEGER NOT NULL,
            status_sync TEXT DEFAULT 'PENDING',
            created_at TEXT
          )
        `);

        // 3. Indexing pada status_sync agar pencarian antrean instan (Modul 15 Langkah 7)
        tx.executeSql(`
          CREATE INDEX IF NOT EXISTS idx_status_sync
          ON offline_pendaftaran (status_sync)
        `);
      },
      function (error) {
        console.error('Gagal membuat tabel SQLite:', error);
        reject(error);
      },
      function () {
        console.log('Seluruh skema tabel SQLite siap digunakan.');
        resolve();
      }
    );
  });
}
