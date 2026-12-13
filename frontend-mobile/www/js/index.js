// www/js/index.js - Logika Utama Aplikasi Mobile Cordova (Modul 4, 12, 15)

// ==========================================================
// KONFIGURASI - WAJIB DIISI SESUAI ENVIRONMENT ANDA
// ==========================================================
const SUPABASE_URL = 'https://wkopfwmqvouapyfyyzoo.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_5R1WOq1LA4xXjVnSnXbflw_0ACrlUPB';
const BACKEND_URL = 'http://localhost:3000'; // Ganti ke IP LAN/Server Backend Anda saat build Android (misal http://192.168.1.100:3000)

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Jalankan onDeviceReady baik di Cordova maupun di Browser preview
if (window.cordova) {
  document.addEventListener('deviceready', onDeviceReady, false);
} else {
  document.addEventListener('DOMContentLoaded', onDeviceReady, false);
}

function isOfflineNow() {
  if (navigator.connection && window.Connection) {
    return navigator.connection.type === window.Connection.NONE;
  }
  return !navigator.onLine;
}

function setNetworkBadge(online) {
  const pill = document.getElementById('network-status');
  if (!pill) return;
  pill.textContent = online ? 'Online' : 'Offline';
  pill.className = 'status-pill ' + (online ? 'online' : 'offline');
}

async function onDeviceReady() {
  console.log('Aplikasi DaftarSertifikasi siap berjalan.');

  // 1. Inisialisasi Database SQLite terlebih dahulu
  try {
    await initDatabase();
  } catch (e) {
    console.error('Init DB error:', e);
    return;
  }

  // 2. Cek sesi login Supabase
  await refreshAuthUI();

  // 3. Daftarkan Event Listener untuk deteksi jaringan internet
  document.addEventListener('online', handleOnline, false);
  document.addEventListener('offline', handleOffline, false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  // 4. Cek status koneksi pertama kali saat aplikasi dibuka
  if (isOfflineNow()) {
    handleOffline();
  } else {
    handleOnline();
  }
}

// ==========================================================
// AUTENTIKASI SUPABASE
// ==========================================================
async function refreshAuthUI() {
  try {
    const { data } = await supabaseClient.auth.getUser();
    const user = data ? data.user : null;
    const authSec = document.getElementById('auth-section');
    const userInfo = document.getElementById('user-info');
    const logoutBtn = document.getElementById('btn-logout');

    if (user) {
      authSec.classList.add('hidden');
      userInfo.classList.remove('hidden');
      logoutBtn.classList.remove('hidden');
      document.getElementById('user-email-label').textContent = user.email;
    } else {
      authSec.classList.remove('hidden');
      userInfo.classList.add('hidden');
      logoutBtn.classList.add('hidden');
    }
  } catch (err) {
    console.warn('Tidak dapat mengecek sesi auth (mungkin offline atau key belum diisi).');
  }
}

async function loginUser() {
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  if (!email || !password) return alert('Isi email dan password!');

  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) return alert('Gagal login: ' + error.message);
  await refreshAuthUI();
}

async function registerUser() {
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  if (!email || !password) return alert('Isi email dan password!');

  const { data, error } = await supabaseClient.auth.signUp({ email, password });
  if (error) return alert('Gagal registrasi: ' + error.message);

  // Buat profil awal jika user langsung terbuat
  if (data && data.user) {
    await supabaseClient.from('profiles').upsert([{ id: data.user.id, nama: email.split('@')[0] }]);
  }
  alert('Registrasi berhasil! Silakan cek email (jika verifikasi aktif) atau langsung login.');
  await refreshAuthUI();
}

async function logoutUser() {
  await supabaseClient.auth.signOut();
  await refreshAuthUI();
}

// ==========================================================
// ONLINE & OFFLINE HANDLERS (Modul 4, 12, 15)
// ==========================================================
function handleOnline() {
  console.log('Aplikasi terhubung ke internet.');
  setNetworkBadge(true);
  flushOfflineQueueToSupabase();
  refreshKatalog();
}

function handleOffline() {
  console.log('Aplikasi kehilangan koneksi internet. Beralih ke data lokal.');
  setNetworkBadge(false);
  getKatalogOffline(function (dataLokal) {
    renderKatalogTampilan(dataLokal);
  });
  updateSyncStatusBadge();
}

async function refreshKatalog() {
  if (isOfflineNow()) {
    handleOffline();
    return;
  }

  try {
    const response = await fetch(`${BACKEND_URL}/api/pelatihan`);
    const result = await response.json();
    if (result.success) {
      saveKatalogToOffline(result.data);
      renderKatalogTampilan(result.data);
    }
  } catch (error) {
    console.warn('Gagal fetch katalog dari server, memuat dari cache SQLite...');
    getKatalogOffline(function (dataLokal) {
      renderKatalogTampilan(dataLokal);
    });
  }
}

function renderKatalogTampilan(listData) {
  const container = document.getElementById('katalog-list');
  container.innerHTML = '';

  if (!listData || listData.length === 0) {
    container.innerHTML = '<div class="card"><p class="muted">Belum ada katalog pelatihan tersedia.</p></div>';
    updateSyncStatusBadge();
    return;
  }

  listData.forEach((item) => {
    container.innerHTML += `
      <div class="card">
        <h3>${item.judul}</h3>
        <p class="muted">${item.deskripsi || '-'}</p>
        <div class="course-meta">
          <span>Sisa Kursi: <strong>${item.kuota_sisa}</strong></span>
          <span>Mulai: ${item.tanggal_mulai ? String(item.tanggal_mulai).substring(0, 10) : '-'}</span>
        </div>
        <button class="btn-primary" style="width:100%;" onclick="daftarPelatihan(${item.id})">Daftar Sekarang</button>
      </div>
    `;
  });

  updateSyncStatusBadge();
}

// Proses Pendaftaran (Online -> Supabase langsung, Offline -> Antrean SQLite)
async function daftarPelatihan(pelatihanId) {
  const { data } = await supabaseClient.auth.getUser();
  const user = data ? data.user : null;

  if (!user) {
    alert('Silakan login terlebih dahulu!');
    return;
  }

  if (isOfflineNow()) {
    simpanPendaftaranOffline(user.id, pelatihanId);
    return;
  }

  const { error } = await supabaseClient.from('pendaftaran').insert([
    { user_id: user.id, pelatihan_id: pelatihanId, status_bayar: 'pending' }
  ]);

  if (error) {
    alert('Gagal mendaftar: ' + error.message);
  } else {
    alert('Pendaftaran berhasil dicatat! Segera lakukan pembayaran.');
    refreshKatalog();
  }
}

// ==========================================================
// SINKRONISASI ANTREAN OFFLINE + CONFLICT RESOLUTION (Modul 15 Langkah 5)
// ==========================================================
async function flushOfflineQueueToSupabase() {
  if (useLocalFallback) {
    const queue = JSON.parse(localStorage.getItem(LS_QUEUE_KEY) || '[]');
    const pending = queue.filter((q) => q.status_sync === 'PENDING');
    if (pending.length === 0) return;

    const updated = [...queue];
    for (const item of pending) {
      const { error } = await supabaseClient.from('pendaftaran').insert([
        { user_id: item.user_id, pelatihan_id: item.pelatihan_id, status_bayar: 'pending' }
      ]);

      const idx = updated.findIndex((x) => x.id === item.id);
      if (!error) {
        if (idx !== -1) updated.splice(idx, 1);
        triggerLocalNotification('Pendaftaran Berhasil!', 'Pendaftaran offline Anda telah disinkronkan ke server.');
      } else {
        console.error('Sinkronisasi gagal untuk ID ' + item.id + ': ', error.message);
        if (idx !== -1) updated[idx].status_sync = 'FAILED';
        triggerLocalNotification('Pendaftaran Gagal', 'Kuota kelas telah penuh atau pendaftaran ditolak saat sinkronisasi.');
      }
    }
    localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(updated));
    updateSyncStatusBadge();
    return;
  }

  db.transaction(function (tx) {
    tx.executeSql("SELECT * FROM offline_pendaftaran WHERE status_sync = 'PENDING'", [], function (tx, results) {
      const len = results.rows.length;
      for (let i = 0; i < len; i++) {
        const item = results.rows.item(i);

        supabaseClient
          .from('pendaftaran')
          .insert([{ user_id: item.user_id, pelatihan_id: item.pelatihan_id, status_bayar: 'pending' }])
          .then(({ error }) => {
            if (!error) {
              db.transaction(function (dbtx) {
                dbtx.executeSql('DELETE FROM offline_pendaftaran WHERE id = ?', [item.id], updateSyncStatusBadge);
              });
              triggerLocalNotification('Pendaftaran Berhasil!', 'Pendaftaran offline Anda telah disinkronkan ke server.');
            } else {
              console.error('Sinkronisasi gagal untuk ID ' + item.id + ': ', error.message);
              db.transaction(function (dbtx) {
                dbtx.executeSql(
                  "UPDATE offline_pendaftaran SET status_sync = 'FAILED' WHERE id = ?",
                  [item.id],
                  updateSyncStatusBadge
                );
              });
              triggerLocalNotification('Pendaftaran Gagal', 'Kuota kelas telah penuh saat Anda offline.');
            }
          });
      }
    });
  });
}
