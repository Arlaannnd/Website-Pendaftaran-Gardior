-- ============================================================================
-- GARDIOR FA - 04. SUPABASE STORAGE BUCKET & RLS POLICIES
-- Bucket private: 'berkas-pendaftaran'
-- Path wajib: {pengguna_id}/{nama_file}
-- Batas ukuran: 2 MB (2097152 bytes), tipe: JPG, PNG, PDF
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'berkas-pendaftaran',
  'berkas-pendaftaran',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'application/pdf'];

-- Policy SELECT: pemilik folder {pengguna_id}/... atau admin (untuk Signed URL)
DROP POLICY IF EXISTS "berkas_storage_select_owner_or_admin" ON storage.objects;
CREATE POLICY "berkas_storage_select_owner_or_admin"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'berkas-pendaftaran'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- Policy INSERT: calon anggota hanya boleh unggah ke folder {auth.uid()}/...
DROP POLICY IF EXISTS "berkas_storage_insert_owner" ON storage.objects;
CREATE POLICY "berkas_storage_insert_owner"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'berkas-pendaftaran'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Policy UPDATE: pemilik folder (saat revisi/ganti berkas) atau admin
DROP POLICY IF EXISTS "berkas_storage_update_owner_or_admin" ON storage.objects;
CREATE POLICY "berkas_storage_update_owner_or_admin"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'berkas-pendaftaran'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'berkas-pendaftaran'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- Policy DELETE: pemilik folder atau admin
DROP POLICY IF EXISTS "berkas_storage_delete_owner_or_admin" ON storage.objects;
CREATE POLICY "berkas_storage_delete_owner_or_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'berkas-pendaftaran'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );
