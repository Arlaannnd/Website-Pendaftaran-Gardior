/**
 * Gardior FA — Backend Service: Autentikasi (Masuk, Daftar, Lupa Sandi, Keluar)
 */
import { supabase, normalizeWhatsapp } from "./supabase-client.js";

/**
 * Daftar akun calon anggota baru.
 * Trigger auth.users -> public.profiles otomatis membuat entri profil
 * dengan role default 'calon_anggota'.
 */
export async function registerAccount({ namaLengkap, email, noWhatsapp, password }) {
  const cleanName = String(namaLengkap || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanWa = normalizeWhatsapp(noWhatsapp);

  if (!cleanName) throw new Error("Nama lengkap wajib diisi.");
  if (!cleanEmail) throw new Error("Email wajib diisi.");
  if (!cleanWa) throw new Error("Nomor WhatsApp wajib diisi.");
  if (!password || password.length < 8) {
    throw new Error("Kata sandi minimal 8 karakter.");
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: {
        nama_lengkap: cleanName,
        no_whatsapp: cleanWa,
      },
    },
  });

  if (error) throw error;
  return data;
}

/**
 * Masuk menggunakan Email ATAU Nomor WhatsApp + Kata Sandi.
 * Resolusi nomor WhatsApp ke email dilakukan melalui RPC resolve_login_email.
 */
export async function loginWithIdentifier({ identifier, password }) {
  const rawIdentifier = String(identifier || "").trim();
  if (!rawIdentifier || !password) {
    throw new Error("Email/No. WhatsApp dan kata sandi wajib diisi.");
  }

  let resolvedEmail = rawIdentifier;
  if (!rawIdentifier.includes("@")) {
    const { data: emailFromRpc, error: rpcError } = await supabase.rpc(
      "resolve_login_email",
      { p_identifier: rawIdentifier }
    );
    if (rpcError) throw rpcError;
    if (!emailFromRpc) {
      throw new Error("Akun dengan nomor WhatsApp tersebut tidak ditemukan.");
    }
    resolvedEmail = emailFromRpc;
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: resolvedEmail.toLowerCase(),
    password,
  });

  if (error) throw error;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", data.user.id)
    .single();

  if (profileError) throw profileError;

  return {
    session: data.session,
    user: data.user,
    profile,
  };
}

/**
 * Kirim email reset kata sandi.
 */
export async function sendPasswordReset(email, redirectTo) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) throw new Error("Masukkan alamat email yang terdaftar.");

  const options = redirectTo ? { redirectTo } : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, options);
  if (error) throw error;
  return true;
}

/**
 * Perbarui kata sandi pengguna yang sedang login (atau setelah klik link reset).
 */
export async function updatePassword(newPassword) {
  if (!newPassword || newPassword.length < 8) {
    throw new Error("Kata sandi baru minimal 8 karakter.");
  }
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return data;
}

/**
 * Keluar dari sesi Supabase saat ini.
 */
export async function logoutAccount(redirectPath = "index.html") {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  if (redirectPath) {
    window.location.replace(redirectPath);
  }
}
