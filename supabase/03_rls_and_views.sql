-- ============================================================================
-- GARDIOR FA - 03. ROW LEVEL SECURITY (RLS), VIEWS, & PERMISSIONS
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. DATABASE VIEW KHUSUS CALON ANGGOTA (TANPA catatan_internal)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_pendaftaran_peserta
WITH (security_barrier = true) AS
SELECT
  id,
  pengguna_id,
  nama_lengkap,
  tempat_lahir,
  tanggal_lahir,
  jenis_kelamin,
  alamat,
  no_whatsapp,
  email,
  asal_sekolah,
  posisi_bermain,
  nama_wali,
  hubungan_wali,
  kontak_wali,
  email_wali,
  status,
  alasan_penolakan,
  created_at,
  updated_at
FROM public.pendaftaran
WHERE pengguna_id = auth.uid()
   OR public.is_admin();

GRANT SELECT ON public.v_pendaftaran_peserta TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. AKTIFKAN RLS DI SEMUA TABEL
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pendaftaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berkas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.riwayat_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifikasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pembayaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anggota ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.konten_akademi ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. POLICIES: profiles
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_no_role_escalation" ON public.profiles;
CREATE POLICY "profiles_update_own_no_role_escalation"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = public.current_user_role()
  );

DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
CREATE POLICY "profiles_admin_update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. POLICIES: konten_akademi (Publik baca, hanya Admin ubah)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "konten_select_public" ON public.konten_akademi;
CREATE POLICY "konten_select_public"
  ON public.konten_akademi FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "konten_admin_insert" ON public.konten_akademi;
CREATE POLICY "konten_admin_insert"
  ON public.konten_akademi FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "konten_admin_update" ON public.konten_akademi;
CREATE POLICY "konten_admin_update"
  ON public.konten_akademi FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "konten_admin_delete" ON public.konten_akademi;
CREATE POLICY "konten_admin_delete"
  ON public.konten_akademi FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. POLICIES: pendaftaran
-- Catatan: SELECT langsung ke tabel pendaftaran hanya untuk Admin agar kolom
-- catatan_internal terlindungi penuh. Calon anggota membaca melalui
-- public.v_pendaftaran_peserta dan menulis melalui RPC submit/resubmit.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "pendaftaran_select_admin_only" ON public.pendaftaran;
CREATE POLICY "pendaftaran_select_admin_only"
  ON public.pendaftaran FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "pendaftaran_insert_owner_or_admin" ON public.pendaftaran;
CREATE POLICY "pendaftaran_insert_owner_or_admin"
  ON public.pendaftaran FOR INSERT
  TO authenticated
  WITH CHECK (
    (auth.uid() = pengguna_id AND status = 'MENUNGGU_VERIFIKASI' AND catatan_internal IS NULL AND alasan_penolakan IS NULL)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "pendaftaran_update_admin_only" ON public.pendaftaran;
CREATE POLICY "pendaftaran_update_admin_only"
  ON public.pendaftaran FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. POLICIES: berkas
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "berkas_select_owner_or_admin" ON public.berkas;
CREATE POLICY "berkas_select_owner_or_admin"
  ON public.berkas FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pendaftaran p
      WHERE p.id = berkas.pendaftaran_id AND p.pengguna_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "berkas_insert_owner_or_admin" ON public.berkas;
CREATE POLICY "berkas_insert_owner_or_admin"
  ON public.berkas FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pendaftaran p
      WHERE p.id = berkas.pendaftaran_id AND p.pengguna_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "berkas_update_owner_or_admin" ON public.berkas;
CREATE POLICY "berkas_update_owner_or_admin"
  ON public.berkas FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pendaftaran p
      WHERE p.id = berkas.pendaftaran_id AND p.pengguna_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pendaftaran p
      WHERE p.id = berkas.pendaftaran_id AND p.pengguna_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 7. POLICIES: riwayat_status (Append-only: hanya SELECT & INSERT)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "riwayat_select_owner_or_admin" ON public.riwayat_status;
CREATE POLICY "riwayat_select_owner_or_admin"
  ON public.riwayat_status FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pendaftaran p
      WHERE p.id = riwayat_status.pendaftaran_id AND p.pengguna_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "riwayat_insert_admin_only" ON public.riwayat_status;
CREATE POLICY "riwayat_insert_admin_only"
  ON public.riwayat_status FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- Tidak ada policy UPDATE atau DELETE agar log audit immutable.

-- ----------------------------------------------------------------------------
-- 8. POLICIES: notifikasi
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "notifikasi_select_owner_or_admin" ON public.notifikasi;
CREATE POLICY "notifikasi_select_owner_or_admin"
  ON public.notifikasi FOR SELECT
  TO authenticated
  USING (auth.uid() = pengguna_id OR public.is_admin());

DROP POLICY IF EXISTS "notifikasi_update_owner_read" ON public.notifikasi;
CREATE POLICY "notifikasi_update_owner_read"
  ON public.notifikasi FOR UPDATE
  TO authenticated
  USING (auth.uid() = pengguna_id)
  WITH CHECK (auth.uid() = pengguna_id);

DROP POLICY IF EXISTS "notifikasi_insert_admin" ON public.notifikasi;
CREATE POLICY "notifikasi_insert_admin"
  ON public.notifikasi FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 9. POLICIES: pembayaran & anggota
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "pembayaran_select_owner_or_admin" ON public.pembayaran;
CREATE POLICY "pembayaran_select_owner_or_admin"
  ON public.pembayaran FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pendaftaran p
      WHERE p.id = pembayaran.pendaftaran_id AND p.pengguna_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "pembayaran_admin_all" ON public.pembayaran;
CREATE POLICY "pembayaran_admin_all"
  ON public.pembayaran FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "anggota_select_owner_or_admin" ON public.anggota;
CREATE POLICY "anggota_select_owner_or_admin"
  ON public.anggota FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pendaftaran p
      WHERE p.id = anggota.pendaftaran_id AND p.pengguna_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "anggota_admin_all" ON public.anggota;
CREATE POLICY "anggota_admin_all"
  ON public.anggota FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 10. HAK EKSEKUSI FUNGSI RPC
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._notify_all_admins(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_nomor_anggota() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.resolve_login_email(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_whatsapp(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.hitung_kelompok_usia(DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_pendaftaran(
  TEXT, TEXT, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  TEXT, TEXT, INT, TEXT, TEXT, INT
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resubmit_pendaftaran(
  TEXT, TEXT, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  TEXT, TEXT, INT, TEXT, TEXT, INT
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verifikasi_pendaftaran(UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_tandai_dihubungi(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_konfirmasi_pembayaran(UUID, DATE, NUMERIC, TEXT, public.kelompok_usia_enum) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_statistik_dashboard() TO authenticated;
