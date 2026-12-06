/**
 * Gardior FA — Backend Service: Portal Calon Anggota (Profil, Edit Akun, Status, Notifikasi)
 */
import {
  supabase,
  getCurrentProfile,
  normalizeWhatsapp,
  getSignedBerkasUrl,
  STATUS_META,
} from "./supabase-client.js";

/**
 * Ambil data lengkap portal pengguna: profil, pendaftaran, berkas, anggota, dan pembayaran.
 */
export async function getUserPortalData() {
  const profile = await getCurrentProfile();
  if (!profile) return null;

  const { data: pendaftaran, error: regError } = await supabase
    .from("v_pendaftaran_peserta")
    .select("*")
    .maybeSingle();

  if (regError) throw regError;

  if (!pendaftaran) {
    return { profile, pendaftaran: null, berkas: [], anggota: null, pembayaran: null };
  }

  const [berkasRes, anggotaRes, pembayaranRes] = await Promise.all([
    supabase.from("berkas").select("*").eq("pendaftaran_id", pendaftaran.id),
    supabase.from("anggota").select("*").eq("pendaftaran_id", pendaftaran.id).maybeSingle(),
    supabase.from("pembayaran").select("*").eq("pendaftaran_id", pendaftaran.id).maybeSingle(),
  ]);

  if (berkasRes.error) throw berkasRes.error;
  if (anggotaRes.error) throw anggotaRes.error;
  if (pembayaranRes.error) throw pembayaranRes.error;

  const berkas = await Promise.all(
    (berkasRes.data || []).map(async (doc) => ({
      ...doc,
      signedUrl: await getSignedBerkasUrl(doc.storage_path).catch(() => null),
    }))
  );

  return {
    profile,
    pendaftaran,
    berkas,
    anggota: anggotaRes.data,
    pembayaran: pembayaranRes.data,
  };
}

/**
 * Perbarui profil akun (nama lengkap & nomor WhatsApp) di public.profiles dan metadata auth.
 */
export async function updateAccountProfile({ namaLengkap, noWhatsapp }) {
  const profile = await getCurrentProfile();
  if (!profile) throw new Error("Sesi tidak ditemukan.");

  const cleanName = String(namaLengkap || "").trim();
  const cleanWa = normalizeWhatsapp(noWhatsapp);

  if (!cleanName) throw new Error("Nama lengkap tidak boleh kosong.");
  if (!cleanWa) throw new Error("Nomor WhatsApp tidak boleh kosong.");

  const { data, error } = await supabase
    .from("profiles")
    .update({
      nama_lengkap: cleanName,
      no_whatsapp: cleanWa,
    })
    .eq("id", profile.id)
    .select()
    .single();

  if (error) throw error;

  await supabase.auth.updateUser({
    data: { nama_lengkap: cleanName, no_whatsapp: cleanWa },
  });

  return data;
}

/**
 * Ambil data pelacak status (vertical stepper 4 tahap + riwayat audit + kontak WA resmi jika disetujui).
 */
export async function getStatusTrackerData() {
  const { data: pendaftaran, error } = await supabase
    .from("v_pendaftaran_peserta")
    .select("*")
    .maybeSingle();

  if (error) throw error;
  if (!pendaftaran) return null;

  const [historyRes, waRes, anggotaRes] = await Promise.all([
    supabase
      .from("riwayat_status")
      .select("id, status_lama, status_baru, catatan, changed_at")
      .eq("pendaftaran_id", pendaftaran.id)
      .order("changed_at", { ascending: true }),
    supabase
      .from("konten_akademi")
      .select("judul, isi")
      .eq("kategori", "KONTAK_WA")
      .maybeSingle(),
    supabase
      .from("anggota")
      .select("nomor_anggota, kelompok_usia, tanggal_bergabung, status_keanggotaan")
      .eq("pendaftaran_id", pendaftaran.id)
      .maybeSingle(),
  ]);

  if (historyRes.error) throw historyRes.error;
  if (waRes.error) throw waRes.error;
  if (anggotaRes.error) throw anggotaRes.error;

  const stepOrder = ["MENUNGGU_VERIFIKASI", "DISETUJUI", "SUDAH_DIHUBUNGI", "SELESAI"];
  const currentIndex = stepOrder.indexOf(pendaftaran.status);

  return {
    pendaftaran,
    statusMeta: STATUS_META[pendaftaran.status] || { label: pendaftaran.status, badgeClass: "" },
    currentStepIndex: currentIndex,
    isRejected: pendaftaran.status === "DITOLAK",
    riwayat: historyRes.data || [],
    kontakAdmin: waRes.data?.isi || null,
    anggota: anggotaRes.data || null,
  };
}

/**
 * Ambil daftar riwayat notifikasi milik pengguna yang login.
 */
export async function fetchNotifikasi({ limit = 50 } = {}) {
  const { data, error } = await supabase
    .from("notifikasi")
    .select("id, pendaftaran_id, judul, isi, is_read, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

/**
 * Hitung jumlah notifikasi yang belum dibaca.
 */
export async function countUnreadNotifikasi() {
  const { count, error } = await supabase
    .from("notifikasi")
    .select("id", { count: "exact", head: true })
    .eq("is_read", false);

  if (error) throw error;
  return count || 0;
}

/**
 * Tandai satu notifikasi sebagai sudah dibaca saat diklik.
 */
export async function markNotifikasiRead(notifikasiId) {
  const { data, error } = await supabase
    .from("notifikasi")
    .update({ is_read: true })
    .eq("id", notifikasiId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Tandai semua notifikasi pengguna sebagai sudah dibaca.
 */
export async function markAllNotifikasiRead() {
  const { error } = await supabase
    .from("notifikasi")
    .update({ is_read: true })
    .eq("is_read", false);

  if (error) throw error;
  return true;
}
