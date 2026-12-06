/**
 * Gardior FA — Supabase Client & Core Backend Helpers
 * Menggunakan @supabase/supabase-js v2 via CDN esm.sh (Vanilla ES Modules).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_CONFIG } from "./supabase-config.js";

const runtimeConfig = typeof window !== "undefined" ? window.GARDIOR_CONFIG || {} : {};
export const SUPABASE_URL = runtimeConfig.SUPABASE_URL || SUPABASE_CONFIG.SUPABASE_URL;
export const SUPABASE_ANON_KEY = runtimeConfig.SUPABASE_ANON_KEY || SUPABASE_CONFIG.SUPABASE_ANON_KEY;

export function isSupabaseConfigured() {
  return (
    Boolean(SUPABASE_URL) &&
    Boolean(SUPABASE_ANON_KEY) &&
    !SUPABASE_URL.includes("https://udoxplanmhctphfftjpw.supabase.co") &&
    !SUPABASE_ANON_KEY.includes("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVkb3hwbGFubWhjdHBoZmZ0anB3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDQ4ODUsImV4cCI6MjExMjEyMDg4NX0.FbRcf8MGC9BbYNptu_NJyCZe7o5E8Pgb84FDf9wh7pA")
  );
}

export const STORAGE_BUCKET = "berkas-pendaftaran";
export const MAX_FILE_SIZE_BYTES = 2097152; // 2 MB
export const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "application/pdf"];
export const SIGNED_URL_TTL_SECONDS = 3600;

export const STATUS_META = {
  MENUNGGU_VERIFIKASI: { label: "Menunggu Verifikasi", badgeClass: "badge-warning" },
  DISETUJUI: { label: "Disetujui", badgeClass: "badge-info" },
  SUDAH_DIHUBUNGI: { label: "Sudah Dihubungi", badgeClass: "badge-primary" },
  SELESAI: { label: "Selesai", badgeClass: "badge-success" },
  DITOLAK: { label: "Ditolak", badgeClass: "badge-danger" },
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/**
 * Normalisasi nomor WhatsApp Indonesia ke format 628xxx (hanya digit).
 */
export function normalizeWhatsapp(rawPhone) {
  if (!rawPhone) return "";
  let digits = String(rawPhone).replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("08")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  return digits;
}

/**
 * Buat tautan https://wa.me/{no_wa} dengan pesan opsional.
 */
export function buildWhatsAppUrl(phone, message = "") {
  const normalized = normalizeWhatsapp(phone);
  if (!normalized) return "";
  const base = `https://wa.me/${normalized}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/**
 * Validasi file unggahan (maks 2 MB, hanya JPG/PNG/PDF atau khusus gambar).
 */
export function validateUploadFile(file, allowedTypes = ALLOWED_MIME_TYPES) {
  if (!file) {
    throw new Error("File belum dipilih.");
  }
  if (!allowedTypes.includes(file.type)) {
    throw new Error("Format berkas tidak didukung. Gunakan JPG, PNG, atau PDF.");
  }
  if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("Ukuran berkas melebihi batas maksimal 2 MB.");
  }
}

/**
 * Ambil Signed URL sementara (1 jam) untuk berkas di bucket private.
 */
export async function getSignedBerkasUrl(storagePath, expiresIn = SIGNED_URL_TTL_SECONDS) {
  if (!storagePath) return null;
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(storagePath, expiresIn);

  if (error) throw error;
  return data.signedUrl;
}

/**
 * Ambil sesi login aktif saat ini (null jika belum login).
 */
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

/**
 * Ambil profil user login dari tabel public.profiles.
 */
export async function getCurrentProfile() {
  const session = await getSession();
  if (!session?.user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", session.user.id)
    .single();

  if (error) throw error;
  return data;
}

/**
 * Guard halaman terproteksi untuk calon anggota / user terautentikasi.
 * Redirect ke halaman login jika sesi tidak ditemukan.
 */
export async function requireAuth(loginPath = "login.html") {
  const session = await getSession();
  if (!session) {
    window.location.replace(loginPath);
    return null;
  }
  const profile = await getCurrentProfile();
  return { session, profile };
}

/**
 * Guard khusus halaman folder /admin/.
 * Redirect ke login jika belum masuk, atau ke beranda jika role !== 'admin'.
 */
export async function requireAdmin({
  loginPath = "login.html",
  homePath = "index.html",
} = {}) {
  const session = await getSession();
  if (!session) {
    window.location.replace(loginPath);
    return null;
  }

  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") {
    window.location.replace(homePath);
    return null;
  }

  return { session, profile };
}
