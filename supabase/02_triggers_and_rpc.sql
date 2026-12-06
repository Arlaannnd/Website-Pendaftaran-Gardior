-- ============================================================================
-- GARDIOR FA - 02. HELPER FUNCTIONS, TRIGGERS, & RPC STATE FLOW
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. UTILITY FUNCTIONS
-- ----------------------------------------------------------------------------

-- Normalisasi nomor WhatsApp Indonesia ke format 628xxx (digit saja)
CREATE OR REPLACE FUNCTION public.normalize_whatsapp(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean TEXT;
BEGIN
  IF p_phone IS NULL THEN
    RETURN NULL;
  END IF;

  v_clean := regexp_replace(trim(p_phone), '[^0-9]', '', 'g');
  IF v_clean = '' THEN
    RETURN NULL;
  END IF;

  IF left(v_clean, 2) = '08' THEN
    v_clean := '62' || substr(v_clean, 2);
  ELSIF left(v_clean, 1) = '0' THEN
    v_clean := '62' || substr(v_clean, 2);
  ELSIF left(v_clean, 1) = '8' THEN
    v_clean := '62' || v_clean;
  END IF;

  RETURN v_clean;
END;
$$;

-- Trigger helper untuk memperbarui kolom updated_at otomatis
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Cek apakah user yang login adalah admin (SECURITY DEFINER agar bebas rekursi RLS)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

-- Ambil role user saat ini (untuk mencegah privilege escalation saat update profiles)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid();
$$;

-- Hitung kelompok usia otomatis dari tanggal lahir
CREATE OR REPLACE FUNCTION public.hitung_kelompok_usia(p_tanggal_lahir DATE)
RETURNS public.kelompok_usia_enum
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_usia INT;
BEGIN
  v_usia := EXTRACT(YEAR FROM age(CURRENT_DATE, p_tanggal_lahir))::INT;

  IF v_usia <= 9 THEN
    RETURN 'U-9'::public.kelompok_usia_enum;
  ELSIF v_usia <= 11 THEN
    RETURN 'U-11'::public.kelompok_usia_enum;
  ELSIF v_usia <= 13 THEN
    RETURN 'U-13'::public.kelompok_usia_enum;
  ELSE
    RETURN 'U-17'::public.kelompok_usia_enum;
  END IF;
END;
$$;

-- Generator nomor anggota unik (GFA-YYYY-0001)
CREATE OR REPLACE FUNCTION public.generate_nomor_anggota()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_seq BIGINT;
BEGIN
  v_seq := nextval('public.anggota_nomor_seq');
  RETURN 'GFA-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(v_seq::TEXT, 4, '0');
END;
$$;

-- Lookup email berdasarkan email atau nomor WhatsApp untuk login
CREATE OR REPLACE FUNCTION public.resolve_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trimmed TEXT := trim(COALESCE(p_identifier, ''));
  v_norm_wa TEXT;
  v_email TEXT;
BEGIN
  IF v_trimmed = '' THEN
    RETURN NULL;
  END IF;

  IF position('@' IN v_trimmed) > 0 THEN
    SELECT email INTO v_email
    FROM public.profiles
    WHERE lower(email) = lower(v_trimmed)
    LIMIT 1;
    RETURN COALESCE(v_email, lower(v_trimmed));
  END IF;

  v_norm_wa := public.normalize_whatsapp(v_trimmed);

  SELECT email INTO v_email
  FROM public.profiles
  WHERE public.normalize_whatsapp(no_whatsapp) = v_norm_wa
  LIMIT 1;

  RETURN v_email;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. AUTH & INTEGRITY TRIGGERS
-- ----------------------------------------------------------------------------

-- Sinkronkan auth.users -> public.profiles saat pendaftaran akun baru
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nama TEXT;
  v_wa TEXT;
BEGIN
  v_nama := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'nama_lengkap'), ''),
    split_part(COALESCE(NEW.email, 'Calon Anggota'), '@', 1)
  );
  v_wa := public.normalize_whatsapp(
    COALESCE(NEW.raw_user_meta_data->>'no_whatsapp', NEW.phone)
  );

  INSERT INTO public.profiles (id, nama_lengkap, email, no_whatsapp, role)
  VALUES (
    NEW.id,
    v_nama,
    lower(NEW.email),
    v_wa,
    'calon_anggota'
  )
  ON CONFLICT (id) DO UPDATE SET
    nama_lengkap = EXCLUDED.nama_lengkap,
    email = EXCLUDED.email,
    no_whatsapp = COALESCE(EXCLUDED.no_whatsapp, public.profiles.no_whatsapp);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Sinkronkan perubahan email dari auth.users ke public.profiles
CREATE OR REPLACE FUNCTION public.handle_auth_user_email_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    UPDATE public.profiles
    SET email = lower(NEW.email)
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_email_updated();

-- Trigger updated_at
DROP TRIGGER IF EXISTS trg_pendaftaran_updated_at ON public.pendaftaran;
CREATE TRIGGER trg_pendaftaran_updated_at
  BEFORE UPDATE ON public.pendaftaran
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_berkas_updated_at ON public.berkas;
CREATE TRIGGER trg_berkas_updated_at
  BEFORE UPDATE ON public.berkas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_anggota_updated_at ON public.anggota;
CREATE TRIGGER trg_anggota_updated_at
  BEFORE UPDATE ON public.anggota
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_konten_updated_at ON public.konten_akademi;
CREATE TRIGGER trg_konten_updated_at
  BEFORE UPDATE ON public.konten_akademi
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Guard: calon anggota tidak boleh mengubah kolom status/alasan/catatan_internal secara langsung
CREATE OR REPLACE FUNCTION public.guard_pendaftaran_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.bypass_pendaftaran_guard', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_admin() THEN
    IF NEW.pengguna_id IS DISTINCT FROM OLD.pengguna_id
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.alasan_penolakan IS DISTINCT FROM OLD.alasan_penolakan
       OR NEW.catatan_internal IS DISTINCT FROM OLD.catatan_internal THEN
      RAISE EXCEPTION 'Akses ditolak: Gunakan prosedur resmi untuk mengubah status pendaftaran.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_pendaftaran_update ON public.pendaftaran;
CREATE TRIGGER trg_guard_pendaftaran_update
  BEFORE UPDATE ON public.pendaftaran
  FOR EACH ROW EXECUTE FUNCTION public.guard_pendaftaran_update();

-- Helper internal untuk mengirim notifikasi ke semua admin
CREATE OR REPLACE FUNCTION public._notify_all_admins(
  p_pendaftaran_id UUID,
  p_judul TEXT,
  p_isi TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifikasi (pengguna_id, pendaftaran_id, judul, isi)
  SELECT p.id, p_pendaftaran_id, p_judul, p_isi
  FROM public.profiles p
  WHERE p.role = 'admin';
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. RPC STATE FLOW (SESUAI BAGIAN 5 SPESIFIKASI TEKNIS)
-- ----------------------------------------------------------------------------

-- 3.1 Step 1: Calon anggota kirim formulir -> MENUNGGU_VERIFIKASI
CREATE OR REPLACE FUNCTION public.submit_pendaftaran(
  p_nama_lengkap TEXT,
  p_tempat_lahir TEXT,
  p_tanggal_lahir DATE,
  p_jenis_kelamin TEXT,
  p_alamat TEXT,
  p_no_whatsapp TEXT,
  p_email TEXT,
  p_asal_sekolah TEXT,
  p_posisi_bermain TEXT,
  p_nama_wali TEXT,
  p_hubungan_wali TEXT,
  p_kontak_wali TEXT,
  p_email_wali TEXT DEFAULT NULL,
  p_pas_foto_path TEXT DEFAULT NULL,
  p_pas_foto_mime TEXT DEFAULT NULL,
  p_pas_foto_size INT DEFAULT NULL,
  p_dokumen_path TEXT DEFAULT NULL,
  p_dokumen_mime TEXT DEFAULT NULL,
  p_dokumen_size INT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pendaftaran_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.pendaftaran WHERE pengguna_id = v_uid) THEN
    RAISE EXCEPTION 'Akun ini sudah memiliki pendaftaran. Gunakan fitur perbaiki/kirim ulang jika berstatus DITOLAK.'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.pendaftaran (
    pengguna_id, nama_lengkap, tempat_lahir, tanggal_lahir, jenis_kelamin,
    alamat, no_whatsapp, email, asal_sekolah, posisi_bermain,
    nama_wali, hubungan_wali, kontak_wali, email_wali, status
  ) VALUES (
    v_uid, trim(p_nama_lengkap), trim(p_tempat_lahir), p_tanggal_lahir, trim(p_jenis_kelamin),
    trim(p_alamat), public.normalize_whatsapp(p_no_whatsapp), lower(trim(p_email)), trim(p_asal_sekolah), trim(p_posisi_bermain),
    trim(p_nama_wali), trim(p_hubungan_wali), public.normalize_whatsapp(p_kontak_wali), NULLIF(lower(trim(p_email_wali)), ''), 'MENUNGGU_VERIFIKASI'
  )
  RETURNING id INTO v_pendaftaran_id;

  IF p_pas_foto_path IS NOT NULL THEN
    INSERT INTO public.berkas (pendaftaran_id, jenis_berkas, storage_path, mime_type, ukuran_file)
    VALUES (v_pendaftaran_id, 'PAS_FOTO', p_pas_foto_path, p_pas_foto_mime, p_pas_foto_size);
  END IF;

  IF p_dokumen_path IS NOT NULL THEN
    INSERT INTO public.berkas (pendaftaran_id, jenis_berkas, storage_path, mime_type, ukuran_file)
    VALUES (v_pendaftaran_id, 'DOKUMEN_IDENTITAS', p_dokumen_path, p_dokumen_mime, p_dokumen_size);
  END IF;

  INSERT INTO public.riwayat_status (pendaftaran_id, admin_id, status_lama, status_baru, catatan)
  VALUES (v_pendaftaran_id, NULL, NULL, 'MENUNGGU_VERIFIKASI', 'Formulir pendaftaran dikirim oleh calon anggota.');

  INSERT INTO public.notifikasi (pengguna_id, pendaftaran_id, judul, isi)
  VALUES (
    v_uid,
    v_pendaftaran_id,
    'Formulir Pendaftaran Diterima',
    'Pendaftaran atas nama ' || trim(p_nama_lengkap) || ' telah masuk dan sedang menunggu verifikasi admin Gardior FA.'
  );

  PERFORM public._notify_all_admins(
    v_pendaftaran_id,
    'Pendaftar Baru Masuk',
    'Calon anggota ' || trim(p_nama_lengkap) || ' telah mengirimkan formulir dan berkas untuk diverifikasi.'
  );

  RETURN v_pendaftaran_id;
END;
$$;

-- 3.2 Step 3: Calon anggota perbaiki & kirim ulang saat DITOLAK -> MENUNGGU_VERIFIKASI
CREATE OR REPLACE FUNCTION public.resubmit_pendaftaran(
  p_nama_lengkap TEXT,
  p_tempat_lahir TEXT,
  p_tanggal_lahir DATE,
  p_jenis_kelamin TEXT,
  p_alamat TEXT,
  p_no_whatsapp TEXT,
  p_email TEXT,
  p_asal_sekolah TEXT,
  p_posisi_bermain TEXT,
  p_nama_wali TEXT,
  p_hubungan_wali TEXT,
  p_kontak_wali TEXT,
  p_email_wali TEXT DEFAULT NULL,
  p_pas_foto_path TEXT DEFAULT NULL,
  p_pas_foto_mime TEXT DEFAULT NULL,
  p_pas_foto_size INT DEFAULT NULL,
  p_dokumen_path TEXT DEFAULT NULL,
  p_dokumen_mime TEXT DEFAULT NULL,
  p_dokumen_size INT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.pendaftaran%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row
  FROM public.pendaftaran
  WHERE pengguna_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pendaftaran tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.status <> 'DITOLAK' THEN
    RAISE EXCEPTION 'Perbaikan & kirim ulang hanya diizinkan saat status DITOLAK.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('app.bypass_pendaftaran_guard', 'on', true);

  UPDATE public.pendaftaran
  SET
    nama_lengkap = trim(p_nama_lengkap),
    tempat_lahir = trim(p_tempat_lahir),
    tanggal_lahir = p_tanggal_lahir,
    jenis_kelamin = trim(p_jenis_kelamin),
    alamat = trim(p_alamat),
    no_whatsapp = public.normalize_whatsapp(p_no_whatsapp),
    email = lower(trim(p_email)),
    asal_sekolah = trim(p_asal_sekolah),
    posisi_bermain = trim(p_posisi_bermain),
    nama_wali = trim(p_nama_wali),
    hubungan_wali = trim(p_hubungan_wali),
    kontak_wali = public.normalize_whatsapp(p_kontak_wali),
    email_wali = NULLIF(lower(trim(p_email_wali)), ''),
    status = 'MENUNGGU_VERIFIKASI',
    alasan_penolakan = NULL
  WHERE id = v_row.id;

  IF p_pas_foto_path IS NOT NULL THEN
    INSERT INTO public.berkas (pendaftaran_id, jenis_berkas, storage_path, mime_type, ukuran_file)
    VALUES (v_row.id, 'PAS_FOTO', p_pas_foto_path, p_pas_foto_mime, p_pas_foto_size)
    ON CONFLICT (pendaftaran_id, jenis_berkas) DO UPDATE SET
      storage_path = EXCLUDED.storage_path,
      mime_type = EXCLUDED.mime_type,
      ukuran_file = EXCLUDED.ukuran_file;
  END IF;

  IF p_dokumen_path IS NOT NULL THEN
    INSERT INTO public.berkas (pendaftaran_id, jenis_berkas, storage_path, mime_type, ukuran_file)
    VALUES (v_row.id, 'DOKUMEN_IDENTITAS', p_dokumen_path, p_dokumen_mime, p_dokumen_size)
    ON CONFLICT (pendaftaran_id, jenis_berkas) DO UPDATE SET
      storage_path = EXCLUDED.storage_path,
      mime_type = EXCLUDED.mime_type,
      ukuran_file = EXCLUDED.ukuran_file;
  END IF;

  INSERT INTO public.riwayat_status (pendaftaran_id, admin_id, status_lama, status_baru, catatan)
  VALUES (v_row.id, NULL, 'DITOLAK', 'MENUNGGU_VERIFIKASI', 'Data dan berkas diperbaiki serta dikirim ulang oleh calon anggota.');

  INSERT INTO public.notifikasi (pengguna_id, pendaftaran_id, judul, isi)
  VALUES (
    v_uid,
    v_row.id,
    'Perbaikan Formulir Terkirim',
    'Perbaikan data pendaftaran atas nama ' || trim(p_nama_lengkap) || ' telah diterima dan menunggu verifikasi ulang admin.'
  );

  PERFORM public._notify_all_admins(
    v_row.id,
    'Pendaftar Mengirim Ulang Berkas',
    'Calon anggota ' || trim(p_nama_lengkap) || ' telah memperbaiki dan mengirim ulang formulirnya.'
  );

  RETURN v_row.id;
END;
$$;

-- 3.3 Step 2 & 4: Admin Tolak (DITOLAK) atau Setujui (DISETUJUI)
CREATE OR REPLACE FUNCTION public.admin_verifikasi_pendaftaran(
  p_pendaftaran_id UUID,
  p_aksi TEXT, -- 'SETUJUI' | 'TOLAK'
  p_alasan_penolakan TEXT DEFAULT NULL,
  p_catatan_internal TEXT DEFAULT NULL
)
RETURNS public.status_pendaftaran
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_row public.pendaftaran%ROWTYPE;
  v_aksi TEXT := upper(trim(COALESCE(p_aksi, '')));
  v_new_status public.status_pendaftaran;
  v_wa_admin TEXT;
  v_notif_judul TEXT;
  v_notif_isi TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya admin yang dapat melakukan verifikasi.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row
  FROM public.pendaftaran
  WHERE id = p_pendaftaran_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pendaftaran tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.status NOT IN ('MENUNGGU_VERIFIKASI', 'DITOLAK') THEN
    RAISE EXCEPTION 'Status saat ini (%) tidak valid untuk verifikasi ulang.', v_row.status;
  END IF;

  PERFORM set_config('app.bypass_pendaftaran_guard', 'on', true);

  IF v_aksi = 'TOLAK' THEN
    IF NULLIF(trim(COALESCE(p_alasan_penolakan, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Alasan penolakan wajib diisi.' USING ERRCODE = '22023';
    END IF;

    v_new_status := 'DITOLAK';

    UPDATE public.pendaftaran
    SET
      status = v_new_status,
      alasan_penolakan = trim(p_alasan_penolakan),
      catatan_internal = COALESCE(NULLIF(trim(p_catatan_internal), ''), catatan_internal)
    WHERE id = p_pendaftaran_id;

    v_notif_judul := 'Berkas Perlu Diperbaiki';
    v_notif_isi := 'Pendaftaran Anda ditolak sementara dengan alasan: ' || trim(p_alasan_penolakan) ||
                   '. Silakan perbaiki formulir dan kirim ulang.';

  ELSIF v_aksi = 'SETUJUI' THEN
    v_new_status := 'DISETUJUI';

    UPDATE public.pendaftaran
    SET
      status = v_new_status,
      alasan_penolakan = NULL,
      catatan_internal = COALESCE(NULLIF(trim(p_catatan_internal), ''), catatan_internal)
    WHERE id = p_pendaftaran_id;

    SELECT COALESCE(isi->>'no_whatsapp_display', isi->>'no_whatsapp', 'Admin Gardior FA')
    INTO v_wa_admin
    FROM public.konten_akademi
    WHERE kategori = 'KONTAK_WA'
    LIMIT 1;

    v_notif_judul := 'Berkas Pendaftaran Disetujui';
    v_notif_isi := 'Selamat! Berkas pendaftaran ' || v_row.nama_lengkap ||
                   ' telah disetujui. Tim admin akan menghubungi via WhatsApp resmi (' ||
                   COALESCE(v_wa_admin, '0812-0000-0000') || ') untuk proses administrasi pembayaran.';
  ELSE
    RAISE EXCEPTION 'Aksi verifikasi harus SETUJUI atau TOLAK.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.riwayat_status (pendaftaran_id, admin_id, status_lama, status_baru, catatan)
  VALUES (
    p_pendaftaran_id,
    v_admin_id,
    v_row.status,
    v_new_status,
    CASE WHEN v_new_status = 'DITOLAK' THEN trim(p_alasan_penolakan) ELSE NULLIF(trim(p_catatan_internal), '') END
  );

  INSERT INTO public.notifikasi (pengguna_id, pendaftaran_id, judul, isi)
  VALUES (v_row.pengguna_id, p_pendaftaran_id, v_notif_judul, v_notif_isi);

  RETURN v_new_status;
END;
$$;

-- 3.4 Step 5: Admin klik Hubungi WA -> SUDAH_DIHUBUNGI + kembalikan URL wa.me
CREATE OR REPLACE FUNCTION public.admin_tandai_dihubungi(
  p_pendaftaran_id UUID,
  p_catatan TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_row public.pendaftaran%ROWTYPE;
  v_wa TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya admin yang dapat menandai status dihubungi.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row
  FROM public.pendaftaran
  WHERE id = p_pendaftaran_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pendaftaran tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  v_wa := public.normalize_whatsapp(COALESCE(NULLIF(v_row.kontak_wali, ''), v_row.no_whatsapp));

  IF v_row.status = 'DISETUJUI' THEN
    PERFORM set_config('app.bypass_pendaftaran_guard', 'on', true);

    UPDATE public.pendaftaran
    SET status = 'SUDAH_DIHUBUNGI'
    WHERE id = p_pendaftaran_id;

    INSERT INTO public.riwayat_status (pendaftaran_id, admin_id, status_lama, status_baru, catatan)
    VALUES (
      p_pendaftaran_id,
      v_admin_id,
      v_row.status,
      'SUDAH_DIHUBUNGI',
      COALESCE(NULLIF(trim(p_catatan), ''), 'Admin menghubungi calon anggota / wali via WhatsApp.')
    );

    INSERT INTO public.notifikasi (pengguna_id, pendaftaran_id, judul, isi)
    VALUES (
      v_row.pengguna_id,
      p_pendaftaran_id,
      'Admin Telah Menghubungi Anda',
      'Admin Gardior FA telah menghubungi nomor WhatsApp Anda terkait informasi pembayaran dan jadwal latihan.'
    );
  ELSIF v_row.status <> 'SUDAH_DIHUBUNGI' THEN
    RAISE EXCEPTION 'Status harus DISETUJUI sebelum ditandai SUDAH_DIHUBUNGI (status saat ini: %).', v_row.status;
  END IF;

  RETURN 'https://wa.me/' || COALESCE(v_wa, '');
END;
$$;

-- 3.5 Step 6: Admin konfirmasi pembayaran -> pembayaran + SELESAI + anggota (nomor_anggota unik)
CREATE OR REPLACE FUNCTION public.admin_konfirmasi_pembayaran(
  p_pendaftaran_id UUID,
  p_tanggal_bayar DATE,
  p_nominal NUMERIC,
  p_catatan TEXT DEFAULT NULL,
  p_kelompok_usia public.kelompok_usia_enum DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_row public.pendaftaran%ROWTYPE;
  v_kelompok public.kelompok_usia_enum;
  v_nomor_anggota TEXT;
  v_anggota_id UUID;
  v_pembayaran_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya admin yang dapat mengonfirmasi pembayaran.' USING ERRCODE = '42501';
  END IF;

  IF p_nominal IS NULL OR p_nominal <= 0 THEN
    RAISE EXCEPTION 'Nominal pembayaran harus lebih dari 0.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.pendaftaran
  WHERE id = p_pendaftaran_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pendaftaran tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.status NOT IN ('DISETUJUI', 'SUDAH_DIHUBUNGI') THEN
    RAISE EXCEPTION 'Pembayaran hanya dapat dikonfirmasi jika status DISETUJUI atau SUDAH_DIHUBUNGI (saat ini: %).', v_row.status;
  END IF;

  PERFORM set_config('app.bypass_pendaftaran_guard', 'on', true);

  INSERT INTO public.pembayaran (pendaftaran_id, admin_id, tanggal_bayar, nominal, catatan)
  VALUES (p_pendaftaran_id, v_admin_id, COALESCE(p_tanggal_bayar, CURRENT_DATE), p_nominal, NULLIF(trim(p_catatan), ''))
  RETURNING id INTO v_pembayaran_id;

  UPDATE public.pendaftaran
  SET status = 'SELESAI'
  WHERE id = p_pendaftaran_id;

  v_kelompok := COALESCE(p_kelompok_usia, public.hitung_kelompok_usia(v_row.tanggal_lahir));
  v_nomor_anggota := public.generate_nomor_anggota();

  INSERT INTO public.anggota (
    pendaftaran_id, nomor_anggota, kelompok_usia, tanggal_bergabung, status_keanggotaan
  ) VALUES (
    p_pendaftaran_id, v_nomor_anggota, v_kelompok, COALESCE(p_tanggal_bayar, CURRENT_DATE), 'AKTIF'
  )
  RETURNING id INTO v_anggota_id;

  INSERT INTO public.riwayat_status (pendaftaran_id, admin_id, status_lama, status_baru, catatan)
  VALUES (
    p_pendaftaran_id,
    v_admin_id,
    v_row.status,
    'SELESAI',
    'Pembayaran Rp ' || to_char(p_nominal, 'FM999G999G999') || ' dikonfirmasi. Nomor anggota: ' || v_nomor_anggota
  );

  INSERT INTO public.notifikasi (pengguna_id, pendaftaran_id, judul, isi)
  VALUES (
    v_row.pengguna_id,
    p_pendaftaran_id,
    'Resmi Menjadi Anggota Gardior FA!',
    'Pembayaran telah dikonfirmasi. Anda resmi terdaftar sebagai anggota Gardior FA (' ||
    v_kelompok::TEXT || ') dengan Nomor Anggota: ' || v_nomor_anggota || '.'
  );

  RETURN jsonb_build_object(
    'pembayaran_id', v_pembayaran_id,
    'anggota_id', v_anggota_id,
    'nomor_anggota', v_nomor_anggota,
    'kelompok_usia', v_kelompok,
    'status', 'SELESAI'
  );
END;
$$;

-- 3.6 Statistik ringkas untuk Dasbor Admin (5 status + total anggota)
CREATE OR REPLACE FUNCTION public.admin_statistik_dashboard()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya admin yang dapat mengakses statistik dasbor.' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'total_pendaftar', (SELECT count(*) FROM public.pendaftaran),
    'menunggu', (SELECT count(*) FROM public.pendaftaran WHERE status = 'MENUNGGU_VERIFIKASI'),
    'disetujui', (SELECT count(*) FROM public.pendaftaran WHERE status = 'DISETUJUI'),
    'dihubungi', (SELECT count(*) FROM public.pendaftaran WHERE status = 'SUDAH_DIHUBUNGI'),
    'selesai', (SELECT count(*) FROM public.pendaftaran WHERE status = 'SELESAI'),
    'ditolak', (SELECT count(*) FROM public.pendaftaran WHERE status = 'DITOLAK'),
    'total_anggota', (SELECT count(*) FROM public.anggota),
    'anggota_u9', (SELECT count(*) FROM public.anggota WHERE kelompok_usia = 'U-9'),
    'anggota_u11', (SELECT count(*) FROM public.anggota WHERE kelompok_usia = 'U-11'),
    'anggota_u13', (SELECT count(*) FROM public.anggota WHERE kelompok_usia = 'U-13'),
    'anggota_u17', (SELECT count(*) FROM public.anggota WHERE kelompok_usia = 'U-17')
  );
END;
$$;
