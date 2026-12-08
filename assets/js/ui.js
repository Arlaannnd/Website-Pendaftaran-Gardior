/**
 * Gardior FA — Shared UI Helpers (Toast, Password Toggle, Formatting, Modal)
 */

let toastTimer = null;

/**
 * Tampilkan notifikasi toast pada elemen #toast / #toastMsg (membuat elemen jika belum ada).
 */
export function showToast(message, durationMs = 3500) {
  let toastEl = document.getElementById("toast") || document.getElementById("toastMsg");
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.id = "toast";
    toastEl.className = "toast hidden";
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, durationMs);
}

const EYE_OPEN_PATHS =
  '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
const EYE_CLOSED_PATHS =
  '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';

/**
 * Toggle tampilkan / sembunyikan kata sandi pada tombol mata.
 */
export function bindPasswordToggle(btn, input, svgEl) {
  if (!btn || !input || !svgEl) return;
  btn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    svgEl.innerHTML = isHidden ? EYE_CLOSED_PATHS : EYE_OPEN_PATHS;
  });
}

/**
 * Escape karakter HTML untuk mencegah XSS saat merender string ke innerHTML.
 */
export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Ambil 2 huruf inisial nama.
 */
export function getInitials(name) {
  const parts = String(name || "GF").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return (parts[0] || "GF").slice(0, 2).toUpperCase();
}

/**
 * Format tanggal ISO (YYYY-MM-DD / TIMESTAMPTZ) ke format Indonesia.
 */
export function formatDateIndo(dateInput, withTime = false) {
  if (!dateInput) return "-";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);

  const opts = { day: "2-digit", month: "short", year: "numeric" };
  if (withTime) {
    opts.hour = "2-digit";
    opts.minute = "2-digit";
  }
  return d.toLocaleDateString("id-ID", opts);
}

/**
 * Hitung umur (tahun) dari tanggal lahir.
 */
export function calculateAgeYears(birthDateStr) {
  if (!birthDateStr) return null;
  const dob = new Date(birthDateStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

/**
 * Format ukuran byte menjadi teks ringkas (KB / MB).
 */
export function formatFileSize(bytes) {
  const num = Number(bytes || 0);
  if (!num) return "0 KB";
  if (num < 1024 * 1024) {
    return `${Math.max(1, Math.round(num / 1024))} KB`;
  }
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Format angka ke Rupiah (Rp 50.000).
 */
export function formatRupiah(amount) {
  const num = Number(amount || 0);
  return `Rp ${num.toLocaleString("id-ID")}`;
}

/**
 * Terjemahkan pesan error Supabase ke pesan ramah berbahasa Indonesia.
 */
export function getFriendlyErrorMessage(err, fallback = "Terjadi kesalahan. Silakan coba lagi.") {
  const msg = String(err?.message || err || "");
  if (!msg) return fallback;
  if (msg.includes("Invalid login credentials")) {
    return "Email / WhatsApp atau kata sandi salah.";
  }
  if (msg.includes("User already registered")) {
    return "Email ini sudah terdaftar. Silakan masuk ke akun Anda.";
  }
  if (msg.includes("Email not confirmed")) {
    return "Email belum dikonfirmasi. Silakan cek kotak masuk email Anda.";
  }
  if (msg.includes("Email address") && msg.includes("is invalid")) {
    return "Email ditolak oleh Supabase Auth. Gunakan alamat email aktif yang valid (atau matikan Confirm Email di pengaturan Supabase Auth untuk testing).";
  }
  if (msg.toLowerCase().includes("rate limit")) {
    return "Terlalu banyak percobaan pengiriman email. Tunggu beberapa menit atau matikan Confirm Email di Supabase Dashboard.";
  }
  if (msg.includes("Database error saving new user")) {
    return "Gagal menyimpan profil baru. Pastikan skrip SQL 01_schema.sql dan 02_triggers_and_rpc.sql sudah dijalankan serta nomor WhatsApp belum dipakai akun lain.";
  }
  if (msg.includes("YOUR_PROJECT_REF")) {
    return "Konfigurasi Supabase belum diisi di assets/js/supabase-config.js.";
  }
  return msg;
}
