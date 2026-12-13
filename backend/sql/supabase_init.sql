-- ==========================================================
-- MODUL 1: Setup PostgreSQL di Supabase
-- Jalankan script ini di SQL Editor Dashboard Supabase Anda
-- ==========================================================

-- 1. Buat Tabel Profil (Relasi dengan auth.users bawaan Supabase)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    nama VARCHAR(150) NOT NULL,
    no_telepon VARCHAR(20),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Buat Tipe ENUM untuk Status Pembayaran & Kelulusan
DO $$ BEGIN
    CREATE TYPE status_pembayaran AS ENUM ('pending', 'lunas', 'expired');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE status_kelulusan AS ENUM ('belum_mulai', 'proses', 'lulus', 'tidak_lulus');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 3. Buat Tabel Pendaftaran (Transaksi Kelas)
CREATE TABLE IF NOT EXISTS public.pendaftaran (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT NOT NULL,
    pelatihan_id INT NOT NULL, -- Merujuk ke ID di MySQL Web
    status_bayar status_pembayaran DEFAULT 'pending',
    status_lulus status_kelulusan DEFAULT 'belum_mulai',
    nilai_akhir NUMERIC(5,2) DEFAULT 0.00,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT unique_user_pelatihan UNIQUE (user_id, pelatihan_id)
);

-- 4. Aktifkan Row Level Security (RLS) agar aman untuk aplikasi Mobile Cordova
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pendaftaran ENABLE ROW LEVEL SECURITY;

-- Policy Profiles: user hanya bisa melihat & mengubah profil miliknya sendiri
CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT
    USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
    ON public.profiles FOR INSERT
    WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id);

-- Policy Pendaftaran: user hanya bisa melihat & mendaftar atas nama dirinya sendiri
CREATE POLICY "Users can view own pendaftaran"
    ON public.pendaftaran FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own pendaftaran"
    ON public.pendaftaran FOR INSERT
    WITH CHECK (auth.uid() = user_id);
