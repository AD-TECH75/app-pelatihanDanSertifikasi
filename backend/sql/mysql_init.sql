-- ==========================================================
-- MODUL 1, 8, 16, 20: Setup Database MySQL / MariaDB (Web Admin)
-- ==========================================================

CREATE DATABASE IF NOT EXISTS db_web_backend;
USE db_web_backend;

-- 1. Tabel Admins / Instruktur (Modul 1)
CREATE TABLE IF NOT EXISTS admins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nama VARCHAR(150) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('admin', 'instruktur') DEFAULT 'instruktur',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Tabel Pelatihan (Modul 1)
CREATE TABLE IF NOT EXISTS pelatihan (
    id INT AUTO_INCREMENT PRIMARY KEY,
    judul VARCHAR(255) NOT NULL,
    deskripsi TEXT,
    kuota_maksimal INT NOT NULL,
    kuota_sisa INT NOT NULL,
    tanggal_mulai DATE NOT NULL,
    instruktur_id INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (instruktur_id) REFERENCES admins(id) ON DELETE SET NULL
);

-- 3. Tabel Pendaftaran Sync (Modul 16 & 20)
-- Menyimpan salinan sinkronisasi dari Supabase Webhook agar Web Admin bisa menilai & mengarsipkan
CREATE TABLE IF NOT EXISTS pendaftaran_sync (
    id VARCHAR(64) PRIMARY KEY, -- UUID dari Supabase public.pendaftaran.id
    supabase_user_id VARCHAR(64) NOT NULL,
    pelatihan_id INT NOT NULL,
    nama_peserta VARCHAR(150) DEFAULT NULL,
    email_peserta VARCHAR(150) DEFAULT NULL,
    status_bayar ENUM('pending', 'lunas', 'expired') DEFAULT 'pending',
    status_lulus ENUM('belum_mulai', 'proses', 'lulus', 'tidak_lulus') DEFAULT 'belum_mulai',
    nilai_akhir DECIMAL(5,2) DEFAULT 0.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_pelatihan_id (pelatihan_id),
    INDEX idx_updated_at (updated_at),
    FOREIGN KEY (pelatihan_id) REFERENCES pelatihan(id) ON DELETE CASCADE
);

-- 4. Tabel Outbox / Log Kegagalan Worker (Modul 8)
CREATE TABLE IF NOT EXISTS failed_jobs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    payload TEXT NOT NULL,
    error_message TEXT,
    failed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================================
-- Seed Data Awal (Opsional untuk pengujian langsung)
-- ==========================================================
INSERT IGNORE INTO admins (id, nama, email, password_hash, role) VALUES
(1, 'Admin Utama', 'admin@sertifikasi.id', '$2b$10$examplehashplaceholder', 'admin'),
(2, 'Instruktur Budi', 'budi@sertifikasi.id', '$2b$10$examplehashplaceholder', 'instruktur');

INSERT IGNORE INTO pelatihan (id, judul, deskripsi, kuota_maksimal, kuota_sisa, tanggal_mulai, instruktur_id) VALUES
(1, 'Fullstack Node.js & Multi-Database Architecture', 'Pelatihan intensif membangun sistem skala enterprise dengan MySQL, PostgreSQL, MongoDB, dan Redis.', 30, 28, '2026-06-01', 2),
(2, 'Apache Cordova Offline-First Mobile Development', 'Membangun aplikasi mobile lintas platform dengan SQLite lokal dan sinkronisasi otomatis.', 25, 25, '2026-06-15', 2),
(3, 'DevOps & Containerization dengan Docker', 'Deploy aplikasi backend dan background worker secara terisolasi menggunakan Docker Compose.', 20, 19, '2026-07-01', 1);

INSERT IGNORE INTO pendaftaran_sync (id, supabase_user_id, pelatihan_id, nama_peserta, email_peserta, status_bayar, status_lulus, nilai_akhir) VALUES
('a1b2c3d4-0001-4000-8000-000000000001', 'u1b2c3d4-0001-4000-8000-000000000001', 1, 'Rian Hidayat', 'rian.hidayat@email.com', 'lunas', 'proses', 85.00),
('a1b2c3d4-0002-4000-8000-000000000002', 'u1b2c3d4-0002-4000-8000-000000000002', 1, 'Siti Nurhaliza', 'siti.nur@email.com', 'lunas', 'belum_mulai', 0.00),
('a1b2c3d4-0003-4000-8000-000000000003', 'u1b2c3d4-0003-4000-8000-000000000003', 3, 'Andi Pratama', 'andi.pratama@email.com', 'pending', 'belum_mulai', 0.00);
