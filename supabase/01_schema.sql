-- ============================================================================
-- GARDIOR FA - 01. DATABASE SCHEMA (PostgreSQL / Supabase)
-- Jalankan berurutan di Supabase SQL Editor: 01 -> 02 -> 03 -> 04 -> 05
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ENUM TYPES
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('calon_anggota', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.status_pendaftaran AS ENUM (
    'MENUNGGU_VERIFIKASI',
    'DITOLAK',
    'DISETUJUI',
    'SUDAH_DIHUBUNGI',
    'SELESAI'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.jenis_berkas_enum AS ENUM ('PAS_FOTO', 'DOKUMEN_IDENTITAS');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.status_keanggotaan_enum AS ENUM ('AKTIF', 'NONAKTIF');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.kelompok_usia_enum AS ENUM ('U-9', 'U-11', 'U-13', 'U-17');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.kategori_konten_enum AS ENUM (
    'HERO',
    'JADWAL_LOKASI',
    'SYARAT',
    'BIAYA_MASUK',
    'KONTAK_WA'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Sequence untuk generator nomor anggota unik (contoh: GFA-2026-0001)
CREATE SEQUENCE IF NOT EXISTS public.anggota_nomor_seq START 1;

-- ----------------------------------------------------------------------------
-- 2. TABLES
-- ----------------------------------------------------------------------------

-- 2.1 profiles (terhubung dengan auth.users via Trigger)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nama_lengkap VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  no_whatsapp VARCHAR(30) UNIQUE,
  role public.user_role NOT NULL DEFAULT 'calon_anggota',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.2 pendaftaran (1 akun = 1 pendaftaran)
CREATE TABLE IF NOT EXISTS public.pendaftaran (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pengguna_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  nama_lengkap VARCHAR(150) NOT NULL,
  tempat_lahir VARCHAR(100) NOT NULL,
  tanggal_lahir DATE NOT NULL,
  jenis_kelamin VARCHAR(30) NOT NULL,
  alamat TEXT NOT NULL,
  no_whatsapp VARCHAR(30) NOT NULL,
  email VARCHAR(255) NOT NULL,
  asal_sekolah VARCHAR(150) NOT NULL,
  posisi_bermain VARCHAR(80) NOT NULL,
  nama_wali VARCHAR(150) NOT NULL,
  hubungan_wali VARCHAR(60) NOT NULL,
  kontak_wali VARCHAR(30) NOT NULL,
  email_wali VARCHAR(255),
  status public.status_pendaftaran NOT NULL DEFAULT 'MENUNGGU_VERIFIKASI',
  alasan_penolakan TEXT,
  catatan_internal TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.3 berkas (maks 2 MB / 2097152 bytes, jpg/png/pdf)
CREATE TABLE IF NOT EXISTS public.berkas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pendaftaran_id UUID NOT NULL REFERENCES public.pendaftaran(id) ON DELETE CASCADE,
  jenis_berkas public.jenis_berkas_enum NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  mime_type VARCHAR(100) NOT NULL CHECK (
    mime_type IN ('image/jpeg', 'image/png', 'application/pdf')
  ),
  ukuran_file INT NOT NULL CHECK (ukuran_file > 0 AND ukuran_file <= 2097152),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (pendaftaran_id, jenis_berkas)
);

-- 2.4 riwayat_status (Log Audit - Append-only)
CREATE TABLE IF NOT EXISTS public.riwayat_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pendaftaran_id UUID NOT NULL REFERENCES public.pendaftaran(id) ON DELETE CASCADE,
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status_lama public.status_pendaftaran,
  status_baru public.status_pendaftaran NOT NULL,
  catatan TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.5 notifikasi
CREATE TABLE IF NOT EXISTS public.notifikasi (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pengguna_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pendaftaran_id UUID REFERENCES public.pendaftaran(id) ON DELETE CASCADE,
  judul VARCHAR(200) NOT NULL,
  isi TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.6 pembayaran
CREATE TABLE IF NOT EXISTS public.pembayaran (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pendaftaran_id UUID NOT NULL UNIQUE REFERENCES public.pendaftaran(id) ON DELETE CASCADE,
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  tanggal_bayar DATE NOT NULL DEFAULT CURRENT_DATE,
  nominal NUMERIC(12, 2) NOT NULL CHECK (nominal > 0),
  catatan TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.7 anggota
CREATE TABLE IF NOT EXISTS public.anggota (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pendaftaran_id UUID NOT NULL UNIQUE REFERENCES public.pendaftaran(id) ON DELETE CASCADE,
  nomor_anggota VARCHAR(40) NOT NULL UNIQUE,
  kelompok_usia public.kelompok_usia_enum NOT NULL,
  tanggal_bergabung DATE NOT NULL DEFAULT CURRENT_DATE,
  status_keanggotaan public.status_keanggotaan_enum NOT NULL DEFAULT 'AKTIF',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2.8 konten_akademi
CREATE TABLE IF NOT EXISTS public.konten_akademi (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kategori public.kategori_konten_enum NOT NULL UNIQUE,
  judul VARCHAR(200) NOT NULL,
  isi JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. INDEXES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_whatsapp ON public.profiles(no_whatsapp);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_status ON public.pendaftaran(status);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_created_at ON public.pendaftaran(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_berkas_pendaftaran ON public.berkas(pendaftaran_id);
CREATE INDEX IF NOT EXISTS idx_riwayat_pendaftaran ON public.riwayat_status(pendaftaran_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifikasi_user_unread ON public.notifikasi(pengguna_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_anggota_kelompok_usia ON public.anggota(kelompok_usia, status_keanggotaan);
