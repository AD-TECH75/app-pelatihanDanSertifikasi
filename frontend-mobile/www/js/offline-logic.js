// www/js/offline-logic.js - Operasi CRUD SQLite, Notifikasi & Badge (Modul 12 & 15)

const LS_CACHE_KEY = 'cache_pelatihan';
const LS_QUEUE_KEY = 'offline_pendaftaran';

// 1. Menyimpan data katalog dari MySQL ke dalam SQLite saat ONLINE (Caching)
function saveKatalogToOffline(dataPelatihan) {
  if (useLocalFallback) {
    localStorage.setItem(LS_CACHE_KEY, JSON.stringify(dataPelatihan || []));
    return;
  }

  db.transaction(
    function (tx) {
      tx.executeSql('DELETE FROM cache_pelatihan');
      (dataPelatihan || []).forEach((item) => {
        tx.executeSql(
          'INSERT INTO cache_pelatihan (id, judul, deskripsi, kuota_sisa, tanggal_mulai) VALUES (?, ?, ?, ?, ?)',
          [item.id, item.judul, item.deskripsi, item.kuota_sisa, item.tanggal_mulai]
        );
      });
    },
    function (err) {
      console.error('Gagal simpan cache:', err);
    }
  );
}

// 2. Membaca data katalog dari SQLite saat ponsel OFFLINE
function getKatalogOffline(callback) {
  if (useLocalFallback) {
    const cached = JSON.parse(localStorage.getItem(LS_CACHE_KEY) || '[]');
    callback(cached);
    return;
  }

  db.transaction(function (tx) {
    tx.executeSql('SELECT * FROM cache_pelatihan', [], function (tx, results) {
      const listPelatihan = [];
      for (let i = 0; i < results.rows.length; i++) {
        listPelatihan.push(results.rows.item(i));
      }
      callback(listPelatihan);
    });
  });
}

// 3. Menyimpan antrean pendaftaran ke SQLite saat OFFLINE
function simpanPendaftaranOffline(userId, pelatihanId) {
  const tempUuid = 'offline_' + Math.random().toString(36).substring(2, 15);
  const now = new Date().toISOString();

  if (useLocalFallback) {
    const queue = JSON.parse(localStorage.getItem(LS_QUEUE_KEY) || '[]');
    queue.push({ id: tempUuid, user_id: userId, pelatihan_id: pelatihanId, status_sync: 'PENDING', created_at: now });
    localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(queue));
    alert('Anda sedang offline. Pendaftaran disimpan lokal dan akan otomatis dikirim saat ada sinyal!');
    updateSyncStatusBadge();
    return;
  }

  db.transaction(function (tx) {
    tx.executeSql(
      'INSERT INTO offline_pendaftaran (id, user_id, pelatihan_id, status_sync, created_at) VALUES (?, ?, ?, ?, ?)',
      [tempUuid, userId, pelatihanId, 'PENDING', now],
      function () {
        alert('Anda sedang offline. Pendaftaran disimpan lokal dan akan otomatis dikirim saat ada sinyal!');
        updateSyncStatusBadge();
      },
      function (tx, err) {
        console.error('Gagal menyimpan antrean offline:', err);
      }
    );
  });
}

// 4. Local Notification Native Cordova (Modul 15 Langkah 6)
function triggerLocalNotification(title, message) {
  if (window.cordova && window.cordova.plugins && window.cordova.plugins.notification) {
    window.cordova.plugins.notification.local.schedule({
      title: title,
      text: message,
      foreground: true,
      smallIcon: 'res://icon',
      sound: true
    });
  } else {
    alert(title + ': ' + message);
  }
}

// 5. Membersihkan Riwayat Antrean Gagal (Modul 15 Langkah 7)
function clearFailedOfflineJobs() {
  if (useLocalFallback) {
    const queue = JSON.parse(localStorage.getItem(LS_QUEUE_KEY) || '[]');
    const filtered = queue.filter((q) => q.status_sync !== 'FAILED');
    localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(filtered));
    alert('Riwayat antrean gagal berhasil dibersihkan dari penyimpanan lokal.');
    updateSyncStatusBadge();
    return;
  }

  db.transaction(function (tx) {
    tx.executeSql("DELETE FROM offline_pendaftaran WHERE status_sync = 'FAILED'", [], function () {
      alert('Riwayat antrean gagal berhasil dibersihkan dari penyimpanan lokal.');
      updateSyncStatusBadge();
    });
  });
}

// 6. Tampilan Badge UI Antrean Offline (Modul 15)
function updateSyncStatusBadge() {
  const badge = document.getElementById('sync-badge');
  if (!badge) return;

  if (useLocalFallback) {
    const queue = JSON.parse(localStorage.getItem(LS_QUEUE_KEY) || '[]');
    const count = queue.filter((q) => q.status_sync === 'PENDING').length;
    if (count > 0) {
      badge.innerHTML = `Ada ${count} pendaftaran tertunda (Offline)`;
      badge.style.display = 'block';
    } else {
      badge.style.display = 'none';
    }
    return;
  }

  db.transaction(function (tx) {
    tx.executeSql(
      "SELECT COUNT(*) as total FROM offline_pendaftaran WHERE status_sync = 'PENDING'",
      [],
      function (tx, results) {
        const count = results.rows.item(0).total;
        if (count > 0) {
          badge.innerHTML = `Ada ${count} pendaftaran tertunda (Offline)`;
          badge.style.display = 'block';
        } else {
          badge.style.display = 'none';
        }
      }
    );
  });
}
