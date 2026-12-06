-- ============================================================================
-- GARDIOR FA - 05. SEED DATA AWAL (konten_akademi & panduan akun admin)
-- ============================================================================

INSERT INTO public.konten_akademi (kategori, judul, isi)
VALUES
  (
    'HERO',
    'Respect, Fairplay Together We Win!',
    '{
      "deskripsi": "Kembangkan bakat dan kemampuan futsal sejak dini bersama Gardior FA. Dapatkan pembinaan yang terarah, pengalaman bermain, dan kesempatan untuk tumbuh menjadi pemain yang lebih baik.",
      "cta_text": "Daftar Sekarang",
      "stat_berdiri": "2023",
      "stat_online": "100%"
    }'::jsonb
  ),
  (
    'JADWAL_LOKASI',
    'Jadwal & Lokasi Latihan',
    '{
      "lokasi": "MAT Futsal, Peninggalan Utara, Ciledug.",
      "jadwal": [
        { "kelompok": "U-9", "waktu": "Sabtu, 12.30 - 14.00 WIB" },
        { "kelompok": "U-11", "waktu": "Sabtu, 14.00 - 16.00 WIB" },
        { "kelompok": "U-13", "waktu": "Sabtu, 16.00 - 18.00 WIB" },
        { "kelompok": "U-17", "waktu": "Rabu, 19.00 - 21.00 WIB" }
      ]
    }'::jsonb
  ),
  (
    'SYARAT',
    'Kelompok Usia & Syarat Pendaftaran',
    '{
      "kelompok_usia": "U-9, U-11, U-13, dan U-17 dibimbing Pelatih Berlisensi.",
      "syarat_ringkas": "Anak Usia 7-17 tahun, Pas Foto, Dokumen Identitas, Data Wali.",
      "daftar_syarat": [
        "Anak usia 7 - 17 tahun",
        "Pas Foto calon siswa terbaru (3x4, maks. 2 MB)",
        "Dokumen Identitas (KIA / Kartu Pelajar / Akta Kelahiran / KK)",
        "Data lengkap Orang Tua / Wali aktif"
      ]
    }'::jsonb
  ),
  (
    'BIAYA_MASUK',
    'Rincian Biaya Masuk',
    '{
      "musim": "Musim Ajaran 2026/2027",
      "rincian": [
        { "nama": "Pendaftaran", "catatan": "Sekali diawal pendaftaran", "nominal": 50000, "satuan": "" },
        { "nama": "SPP Bulanan", "catatan": "Bimbingan pelatih berlisensi", "nominal": 60000, "satuan": "/ bulan" },
        { "nama": "HTM Lapangan", "catatan": "Fasilitas GOR", "nominal": 10000, "satuan": "/ sesi" },
        { "nama": "Jersey Latihan/Tanding", "catatan": "1 Set Official Gardior + Nama", "nominal": 150000, "satuan": "/ jersey" }
      ]
    }'::jsonb
  ),
  (
    'KONTAK_WA',
    'Kontak Resmi Admin Gardior FA',
    '{
      "no_whatsapp": "6281234567890",
      "no_whatsapp_display": "0812-3456-7890",
      "nama_admin": "Admin Gardior FA",
      "template_pesan": "Halo, kami dari Admin Gardior FA ingin mengonfirmasi pendaftaran dan administrasi pembayaran atas nama {nama_siswa}."
    }'::jsonb
  )
ON CONFLICT (kategori) DO UPDATE SET
  judul = EXCLUDED.judul,
  isi = EXCLUDED.isi,
  updated_at = now();

-- ============================================================================
-- CATATAN MEMBUAT AKUN ADMIN PERTAMA:
-- 1. Buat user melalui Supabase Dashboard -> Authentication -> Users -> Add user
--    (atau daftar melalui halaman register seperti biasa).
-- 2. Jalankan query berikut dengan mengganti email admin Anda:
--
-- UPDATE public.profiles
-- SET role = 'admin'
-- WHERE email = 'admin@gardiorfa.id';
-- ============================================================================
