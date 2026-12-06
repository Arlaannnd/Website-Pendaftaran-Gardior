# AI CODING SPEC: Website Pendaftaran Gardior FA

> **Aturan Utama untuk AI:**
> Bangun aplikasi web responsif (*mobile-first*) berbahasa Indonesia untuk pendaftaran anggota akademi futsal **Gardior FA** menggunakan **HTML5, CSS3 murni (Vanilla CSS), dan JavaScript (ES Modules)** untuk deploy di **Vercel**, serta **Supabase** (Auth, PostgreSQL, Storage) sebagai backend.
> **PENTING:** Jangan gunakan framework CSS seperti Tailwind atau Bootstrap, dan jangan gunakan framework JS seperti React/Next.js. Gunakan file `.html`, `.css`, dan `.js` murni dengan desain modular yang rapi.

## 1. Tech Stack & Struktur Proyek (Vanilla HTML/CSS/JS + Supabase + Vercel)

* **Frontend:** HTML5 Semantik, CSS3 Murni (menggunakan CSS Variables di `assets/css/style.css`), dan Vanilla JavaScript (`type="module"`).
* **Backend & Database:** Supabase (PostgreSQL + Supabase Auth + Supabase Storage) menggunakan `@supabase/supabase-js` v2 via CDN (`esm.sh` / `jsdelivr`).
* **Deployment:** Vercel (Static Site Hosting dengan `vercel.json` untuk routing rapi).
* **Struktur Folder Wajib:**
  ```text
  /
  ├── index.html                  # Beranda publik & mode inline edit admin
  ├── login.html                  # Halaman Masuk & Daftar Akun (tab switcher)
  ├── pendaftaran.html            # Formulir pendaftaran 3 langkah
  ├── profil.html                 # Profil calon anggota & rincian berkas
  ├── edit-akun.html              # Form ubah profil & kata sandi
  ├── status.html                 # Pelacak status (vertical stepper) & info penolakan
  ├── notifikasi.html             # Daftar riwayat notifikasi
  ├── admin/
  │   ├── index.html              # Dasbor Admin (Tab Pendaftar & Tab Anggota)
  │   └── detail-pendaftar.html   # Detail berkas pendaftar & form verifikasi admin
  ├── assets/
  │   ├── css/
  │   │   └── style.css           # Global styles, CSS variables, komponen kartu & responsif
  │   └── js/
  │       ├── supabase-client.js  # Inisialisasi client Supabase & helper auth/guard
  │       ├── public.js           # Logika beranda & inline edit konten admin
  │       ├── auth.js             # Logika login, register, reset password
  │       ├── pendaftaran.js      # Logika multi-step form & upload file ke Storage
  │       ├── user-portal.js      # Logika profil, edit akun, status stepper, & notifikasi
  │       └── admin.js            # Logika dasbor admin, verifikasi, pembayaran, & ekspor Excel/PDF
  └── vercel.json                 # Konfigurasi cleanUrls & header keamanan
  ```

## 2. Panduan Gaya Visual & UI/UX (CSS Variables)

* **Palet Warna (`:root` di `style.css`):**
  * `--color-primary: #1D63ED;` (Biru Royal — tombol utama, indikator aktif, badge kategori)
  * `--color-primary-hover: #154EC2;`
  * `--color-navy: #0A192F;` (Biru Navy Gelap — banner hero, header kartu login, banner CTA)
  * `--color-accent: #FACC15;` (Kuning Emas — tombol CTA khusus & garis pemisah judul)
  * `--color-bg: #F8FAFC;` (Latar belakang halaman)
  * `--color-card: #FFFFFF;` (Kartu putih bersih dengan `border-radius: 16px` dan `box-shadow` halus)
  * `--color-text: #0F172A;` & `--color-muted: #64748B;`
  * *Status Badges:* Kuning (`Menunggu Verifikasi`), Biru Muda (`Disetujui`), Biru (`Sudah Dihubungi`), Hijau (`Selesai`), Merah (`Ditolak`).
* **Tipografi & Tata Letak:** Font `'Plus Jakarta Sans'` / `'Inter'` dari Google Fonts, desain *mobile-first* dengan CSS Flexbox & CSS Grid, navbar atas minimalis dengan logo **GARDIOR FA** di kiri dan navigasi/ikon di kanan, serta footer hak cipta di bagian bawah.

## 3. Peran & Aturan Bisnis Inti

* **Pengunjung (Public):** Hanya bisa melihat `index.html`.
* **Calon Anggota (`calon_anggota`):** Daftar akun, login (email/WA), isi 1 formulir pendaftaran (3 langkah), cek status, dan lihat notifikasi.
* **Admin (`admin`):** Verifikasi berkas (Setujui / Tolak + alasan), hubungi via link `https://wa.me/{no_wa}`, catat pembayaran manual, kelola data anggota, edit konten beranda, dan ekspor Excel/PDF (gunakan library CDN seperti SheetJS `xlsx` dan `jspdf`). Akun admin dibuat langsung lewat Supabase Dashboard/SQL.
* **Pembayaran & WhatsApp:** Tidak ada *payment gateway* atau *WA Bot*. Pembayaran dilakukan manual di luar sistem via WhatsApp, lalu admin menginput konfirmasi pembayaran di sistem agar status berubah menjadi `SELESAI` dan otomatis masuk ke daftar anggota.
* **1 Akun = 1 Pendaftaran:** Jika status `DITOLAK`, calon anggota mengedit data/berkas pada entri yang sama lalu kirim ulang (*resubmit*).

## 4. Skema Database (Supabase PostgreSQL)

### `profiles` *(terhubung dengan `auth.users` Supabase via Trigger)*
* `id` (UUID, PK, FK -> `auth.users.id` ON DELETE CASCADE)
* `nama_lengkap` (VARCHAR)
* `email` (VARCHAR, UNIQUE)
* `no_whatsapp` (VARCHAR, UNIQUE)
* `role` (ENUM: `'calon_anggota'`, `'admin'`, default `'calon_anggota'`)
* `created_at` (TIMESTAMPTZ, default `now()`)

### `pendaftaran`
* `id` (UUID, PK, default `gen_random_uuid()`)
* `pengguna_id` (UUID, FK -> `profiles.id`, UNIQUE)
* `nama_lengkap`, `tempat_lahir`, `tanggal_lahir` (DATE), `jenis_kelamin`, `alamat`, `no_whatsapp`, `email`, `asal_sekolah`, `posisi_bermain`
* `nama_wali`, `hubungan_wali`, `kontak_wali`, `email_wali` (nullable)
* `status` (ENUM: `'MENUNGGU_VERIFIKASI'`, `'DITOLAK'`, `'DISETUJUI'`, `'SUDAH_DIHUBUNGI'`, `'SELESAI'`)
* `alasan_penolakan` (TEXT, nullable)
* `catatan_internal` (TEXT, nullable — khusus admin)
* `created_at`, `updated_at` (TIMESTAMPTZ)

### `berkas`
* `id` (UUID, PK, default `gen_random_uuid()`)
* `pendaftaran_id` (UUID, FK -> `pendaftaran.id` ON DELETE CASCADE)
* `jenis_berkas` (ENUM: `'PAS_FOTO'`, `'DOKUMEN_IDENTITAS'`)
* `storage_path` (VARCHAR — path objek di bucket private `berkas-pendaftaran`)
* `mime_type` (VARCHAR — jpg/png/pdf)
* `ukuran_file` (INT — maks 2 MB / `2097152` bytes)

### `riwayat_status` *(Log Audit — Append-only)*
* `id` (UUID, PK), `pendaftaran_id` (FK), `admin_id` (FK -> `profiles.id`, nullable), `status_lama`, `status_baru`, `catatan`, `changed_at` (TIMESTAMPTZ, default `now()`)

### `notifikasi`
* `id` (UUID, PK), `pengguna_id` (FK -> `profiles.id`), `pendaftaran_id` (FK, nullable), `judul`, `isi`, `is_read` (BOOLEAN, default `false`), `created_at` (TIMESTAMPTZ)

### `pembayaran`
* `id` (UUID, PK), `pendaftaran_id` (FK, UNIQUE), `admin_id` (FK -> `profiles.id`), `tanggal_bayar` (DATE), `nominal` (NUMERIC), `catatan` (TEXT, nullable)

### `anggota`
* `id` (UUID, PK), `pendaftaran_id` (FK, UNIQUE), `nomor_anggota` (VARCHAR, UNIQUE), `kelompok_usia` (`U-9`/`U-11`/`U-13`/`U-17`), `tanggal_bergabung` (DATE), `status_keanggotaan` (ENUM: `'AKTIF'`, `'NONAKTIF'`)

### `konten_akademi`
* `id` (UUID, PK), `kategori` (UNIQUE: `'HERO'`, `'JADWAL_LOKASI'`, `'SYARAT'`, `'BIAYA_MASUK'`, `'KONTAK_WA'`), `judul`, `isi` (JSONB/TEXT), `updated_at` (TIMESTAMPTZ)

## 5. Alur Perubahan Status (*State Flow*)

Setiap perubahan status wajib menyimpan log ke `riwayat_status` dan membuat `notifikasi` untuk pengguna:
1. **Kirim Formulir** $\rightarrow$ `MENUNGGU_VERIFIKASI` (kirim notif ke calon anggota & admin).
2. **Admin Tolak** $\rightarrow$ `DITOLAK` (wajib isi `alasan_penolakan` $\rightarrow$ kirim notif ke calon anggota).
3. **Calon Anggota Perbaiki & Kirim Ulang** $\rightarrow$ update data/berkas yang sama $\rightarrow$ status kembali ke `MENUNGGU_VERIFIKASI`.
4. **Admin Setujui** $\rightarrow$ `DISETUJUI` (kirim notif + tampilkan nomor WhatsApp resmi admin).
5. **Admin Klik Hubungi WA** $\rightarrow$ buka `https://wa.me/{no_whatsapp}` $\rightarrow$ `SUDAH_DIHUBUNGI`.
6. **Admin Konfirmasi Pembayaran** $\rightarrow$ simpan ke tabel `pembayaran` $\rightarrow$ `SELESAI` $\rightarrow$ otomatis insert ke tabel `anggota` dengan `nomor_anggota` unik.

## 6. Spesifikasi Halaman & Komponen UI/UX

* **`index.html` (Beranda Publik & Mode Edit Admin):**
  * *Hero Banner:* Judul *"Respect, Fairplay Together We Win!"*, tombol `Daftar Sekarang`, dan kartu statistik (*2023 Berdiri*, *100% Pendaftaran Online*).
  * *Alur Pendaftaran:* 5 kartu langkah bernomor (`1. Buat akun & login` s.d. `5. Anggota Gardior FA`).
  * *Informasi Akademi & Biaya:* Grid 2 kolom — kiri berisi Jadwal & Lokasi latihan per kategori usia, Kelompok Usia, dan Syarat; kanan berisi Rincian Biaya Masuk (Pendaftaran, SPP Bulanan, HTM Lapangan, Jersey).
  * *Mode Admin:* Jika sesi login memiliki `role === 'admin'`, munculkan tombol `Dasbor Admin` di navbar dan tombol kecil `Edit` (modal form) di bagian Hero, Informasi Akademi, dan Biaya Pendaftaran.
* **`login.html` (Masuk & Daftar Akun):**
  * Kartu terpusat dengan header Navy berlogo Gardior FA, switcher tab `Masuk` (Email/No. WA + Password + modal lupa sandi) dan `Daftar Akun` (Nama Lengkap, Email, No. WA, Password min. 8 karakter, Konfirmasi Password).
* **`pendaftaran.html` (Formulir 3 Langkah):**
  * Indikator progres horizontal di atas (`1. Data Diri` — `2. Wali` — `3. Berkas`) yang berpindah antar-langkah menggunakan JS tanpa reload halaman.
  * *Langkah 1:* Nama lengkap, jenis kelamin, posisi bermain, tempat & tanggal lahir, asal sekolah, alamat domisili lengkap.
  * *Langkah 2:* Nama lengkap wali, hubungan dengan calon siswa, nomor WA aktif wali, email wali.
  * *Langkah 3:* Area *drag-and-drop* / `<input type="file">` untuk unggah **Pas Foto (3x4)** dan **Dokumen Identitas (KIA / Kartu Pelajar / Akta)** (PDF/PNG/JPG maks. 2 MB) dengan validasi ukuran JS + checkbox pernyataan keabsahan data.
* **`profil.html` & `edit-akun.html`:**
  * Header inisial pemain + kelompok usia & posisi, kartu rincian Informasi Calon Siswa, Informasi Orang Tua/Wali, status berkas (`Tervalidasi`), tautan navigasi cepat ke Status/Notifikasi/Edit Akun, serta tombol `Keluar Akun`.
* **`status.html`:**
  * *Vertical Stepper* 4 tahapan (`Menunggu Verifikasi` $\rightarrow$ `Disetujui` $\rightarrow$ `Sudah Dihubungi` $\rightarrow$ `Selesai`) beserta kotak info *Langkah berikutnya*. Jika status `Ditolak`, tampilkan kartu peringatan merah di sampingnya berisi `Alasan Penolakan` dan tombol `Perbaiki Formulir & Berkas` menuju `pendaftaran.html?mode=edit`.
* **`notifikasi.html`:**
  * Daftar kartu riwayat notifikasi dengan border merah muda dan badge `BARU` untuk notifikasi yang belum dibaca (`is_read = false`), otomatis menandai sudah dibaca saat diklik.
* **`admin/index.html` & `admin/detail-pendaftar.html` (Dasbor Admin):**
  * Switcher tab atas: `Pendaftar` dan `Anggota`.
  * *Tab Pendaftar:* Kartu ringkasan statistik 5 kolom (*Menunggu*, *Disetujui*, *Dihubungi*, *Selesai Terverifikasi*, *Ditolak/Arsip*), pencarian nama real-time, filter pill status, dan daftar kartu pendaftar dengan tombol aksi kontekstual (`Lihat`, `Hubungi WA`, `Konfirmasi Pembayaran`, `Gabung Anggota`).
  * *Detail Berkas Pendaftar (`admin/detail-pendaftar.html?id=...`):* Biodata lengkap calon siswa & wali, kartu lampiran dokumen dengan tombol `Lihat Foto`/`Buka Dokumen` dan `Unduh File` (*Signed URL*), kolom teks `Catatan Verifikasi Admin`, serta tombol bawah `Revisi` (memunculkan modal alasan penolakan) dan `Setujui Berkas`.
  * *Tab Anggota:* Pencarian nama, filter pill kategori usia (`Semua`, `U-9`, `U-11`, `U-13`, `U-17`), tombol `Muat Lebih Banyak`, dan tombol hijau lebar `Unduh Data (Excel)` / PDF.

## 7. Keamanan Supabase & Konfigurasi Vercel

* **Proteksi Halaman Client-Side (`supabase-client.js`):**
  * Karena tidak ada server middleware pada situs statis, setiap halaman terproteksi (`pendaftaran.html`, `profil.html`, `status.html`, `notifikasi.html`) wajib menjalankan pengecekan `supabase.auth.getSession()` saat halaman dimuat dan me-redirect ke `login.html` jika belum login.
  * Halaman di dalam folder `/admin/` wajib mengecek `role === 'admin'` dari tabel `profiles`; jika bukan admin, langsung redirect ke `index.html`.
* **Supabase Row Level Security (RLS) — Keamanan Utama:**
  * Karena kredensial `SUPABASE_ANON_KEY` berada di file JS frontend, keamanan data **100% bergantung pada RLS di Supabase**. Aktifkan RLS pada semua tabel:
  * `konten_akademi`: `SELECT` publik (`anon` & `authenticated`), `INSERT/UPDATE/DELETE` hanya `role = 'admin'`.
  * `pendaftaran`, `berkas`, `notifikasi`: `SELECT/INSERT/UPDATE` hanya pemilik data (`auth.uid() = pengguna_id`) atau `role = 'admin'`. Buat Database View atau batasi kolom agar `catatan_internal` hanya bisa di-`SELECT` oleh admin.
  * `riwayat_status`: Hanya mengizinkan `SELECT` dan `INSERT` (tanpa policy `UPDATE` atau `DELETE` agar *immutable*).
  * `pembayaran` & `anggota`: Hanya bisa dimodifikasi oleh `role = 'admin'` (dan `SELECT` data miliknya sendiri untuk calon anggota).
* **Supabase Storage (`berkas-pendaftaran`):** Atur bucket sebagai **Private**. Gunakan struktur folder `{pengguna_id}/{nama_file}` dan tampilkan file hanya menggunakan `supabase.storage.from('berkas-pendaftaran').createSignedUrl(path, 3600)`.
* **Konfigurasi `vercel.json`:**
  ```json
  {
    "cleanUrls": true,
    "trailingSlash": false
  }
  ```