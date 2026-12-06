# Backend Supabase — Website Pendaftaran Gardior FA

## 1. Urutan Eksekusi Skrip SQL (Supabase SQL Editor)

Jalankan file di folder `supabase/` secara berurutan pada **SQL Editor** project Supabase Anda:

1. `01_schema.sql` — Membuat ENUM, sequence `anggota_nomor_seq`, 8 tabel inti (`profiles`, `pendaftaran`, `berkas`, `riwayat_status`, `notifikasi`, `pembayaran`, `anggota`, `konten_akademi`), dan index.
2. `02_triggers_and_rpc.sql` — Membuat fungsi normalisasi WhatsApp, helper `is_admin()`, trigger `handle_new_user` (`auth.users` -> `profiles`), trigger `updated_at`, guard keamanan, serta RPC state flow (`submit_pendaftaran`, `resubmit_pendaftaran`, `admin_verifikasi_pendaftaran`, `admin_tandai_dihubungi`, `admin_konfirmasi_pembayaran`, `admin_statistik_dashboard`, `resolve_login_email`).
3. `03_rls_and_views.sql` — Mengaktifkan RLS di semua tabel, membuat view `v_pendaftaran_peserta` (menyembunyikan `catatan_internal` dari non-admin), membuat policy akses per peran, dan mengatur `GRANT EXECUTE` pada RPC.
4. `04_storage.sql` — Membuat bucket private `berkas-pendaftaran` (maks. 2 MB, JPG/PNG/PDF) dan policy `storage.objects` untuk folder `{pengguna_id}/{nama_file}` serta akses admin.
5. `05_seed.sql` — Mengisi data awal `konten_akademi` (`HERO`, `JADWAL_LOKASI`, `SYARAT`, `BIAYA_MASUK`, `KONTAK_WA`).

## 2. Membuat Akun Admin Pertama

1. Daftarkan akun melalui aplikasi atau **Authentication -> Users -> Add user** di Supabase Dashboard.
2. Jalankan query SQL berikut di Supabase SQL Editor:
   ```sql
   UPDATE public.profiles
   SET role = 'admin'
   WHERE email = 'admin@gardiorfa.id';
   ```

## 3. Konfigurasi Kredensial Frontend (`assets/js/supabase-client.js`)

Isi `DEFAULT_SUPABASE_URL` dan `DEFAULT_SUPABASE_ANON_KEY` di `assets/js/supabase-client.js` (atau definisikan `window.GARDIOR_CONFIG = { SUPABASE_URL, SUPABASE_ANON_KEY }` sebelum modul JS dimuat).
