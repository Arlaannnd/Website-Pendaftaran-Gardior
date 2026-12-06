/**
 * Gardior FA — Backend Service: Formulir Pendaftaran 3 Langkah & Upload Storage
 */
import {
  supabase,
  STORAGE_BUCKET,
  ALLOWED_MIME_TYPES,
  validateUploadFile,
  getSignedBerkasUrl,
} from "./supabase-client.js";

const PHOTO_MIME_TYPES = ["image/jpeg", "image/png"];

/**
 * Konversi tanggal input (dd/mm/yyyy atau yyyy-mm-dd) menjadi YYYY-MM-DD untuk PostgreSQL DATE.
 */
export function normalizeIsoDate(rawDate) {
  const val = String(rawDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;

  const dmy = val.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }
  throw new Error("Format tanggal lahir tidak valid. Gunakan dd/mm/yyyy atau yyyy-mm-dd.");
}

/**
 * Bersihkan nama file agar aman disimpan di Supabase Storage.
 */
function sanitizeFilename(originalName) {
  return String(originalName || "file")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Unggah file berkas ke bucket private 'berkas-pendaftaran' pada folder {pengguna_id}/{nama_file}.
 */
export async function uploadBerkasFile(userId, jenisBerkas, file) {
  if (!userId) throw new Error("ID pengguna tidak ditemukan.");

  const allowed = jenisBerkas === "PAS_FOTO" ? PHOTO_MIME_TYPES : ALLOWED_MIME_TYPES;
  validateUploadFile(file, allowed);

  const safeName = sanitizeFilename(file.name);
  const prefix = jenisBerkas === "PAS_FOTO" ? "pas_foto" : "dokumen_identitas";
  const storagePath = `${userId}/${prefix}_${Date.now()}_${safeName}`;

  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: true,
    });

  if (error) throw error;

  return {
    jenis_berkas: jenisBerkas,
    storage_path: storagePath,
    mime_type: file.type,
    ukuran_file: file.size,
  };
}

/**
 * Ambil data pendaftaran aktif milik user (via v_pendaftaran_peserta) beserta berkas & signed URL
 * untuk kebutuhan mode edit (?mode=edit saat status DITOLAK).
 */
export async function getMyRegistrationForForm() {
  const { data: pendaftaran, error } = await supabase
    .from("v_pendaftaran_peserta")
    .select("*")
    .maybeSingle();

  if (error) throw error;
  if (!pendaftaran) return null;

  const { data: berkasRows, error: berkasError } = await supabase
    .from("berkas")
    .select("*")
    .eq("pendaftaran_id", pendaftaran.id);

  if (berkasError) throw berkasError;

  const berkasWithUrls = await Promise.all(
    (berkasRows || []).map(async (item) => ({
      ...item,
      signedUrl: await getSignedBerkasUrl(item.storage_path).catch(() => null),
    }))
  );

  return { pendaftaran, berkas: berkasWithUrls };
}

/**
 * Validasi payload 3 langkah sebelum dikirim ke backend.
 */
function buildRpcPayload(formData, uploadedPasFoto, uploadedDokumen) {
  const requiredFields = [
    ["nama_lengkap", "Nama lengkap calon siswa"],
    ["tempat_lahir", "Tempat lahir"],
    ["tanggal_lahir", "Tanggal lahir"],
    ["jenis_kelamin", "Jenis kelamin"],
    ["alamat", "Alamat domisili"],
    ["no_whatsapp", "Nomor WhatsApp"],
    ["email", "Email"],
    ["asal_sekolah", "Asal sekolah"],
    ["posisi_bermain", "Posisi bermain"],
    ["nama_wali", "Nama lengkap wali"],
    ["hubungan_wali", "Hubungan wali"],
    ["kontak_wali", "Nomor WhatsApp wali"],
  ];

  for (const [key, label] of requiredFields) {
    if (!String(formData[key] || "").trim()) {
      throw new Error(`${label} wajib diisi.`);
    }
  }

  return {
    p_nama_lengkap: formData.nama_lengkap.trim(),
    p_tempat_lahir: formData.tempat_lahir.trim(),
    p_tanggal_lahir: normalizeIsoDate(formData.tanggal_lahir),
    p_jenis_kelamin: formData.jenis_kelamin.trim(),
    p_alamat: formData.alamat.trim(),
    p_no_whatsapp: formData.no_whatsapp.trim(),
    p_email: formData.email.trim(),
    p_asal_sekolah: formData.asal_sekolah.trim(),
    p_posisi_bermain: formData.posisi_bermain.trim(),
    p_nama_wali: formData.nama_wali.trim(),
    p_hubungan_wali: formData.hubungan_wali.trim(),
    p_kontak_wali: formData.kontak_wali.trim(),
    p_email_wali: formData.email_wali ? formData.email_wali.trim() : null,
    p_pas_foto_path: uploadedPasFoto?.storage_path || null,
    p_pas_foto_mime: uploadedPasFoto?.mime_type || null,
    p_pas_foto_size: uploadedPasFoto?.ukuran_file || null,
    p_dokumen_path: uploadedDokumen?.storage_path || null,
    p_dokumen_mime: uploadedDokumen?.mime_type || null,
    p_dokumen_size: uploadedDokumen?.ukuran_file || null,
  };
}

/**
 * Langkah akhir pendaftaran baru: unggah berkas lalu panggil RPC submit_pendaftaran.
 */
export async function submitRegistration(formData, { pasFotoFile, dokumenFile } = {}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData?.session?.user?.id;
  if (!userId) throw new Error("Sesi login tidak ditemukan.");

  if (!pasFotoFile) throw new Error("Pas Foto calon siswa wajib diunggah.");
  if (!dokumenFile) throw new Error("Dokumen Identitas wajib diunggah.");

  const [uploadedFoto, uploadedDoc] = await Promise.all([
    uploadBerkasFile(userId, "PAS_FOTO", pasFotoFile),
    uploadBerkasFile(userId, "DOKUMEN_IDENTITAS", dokumenFile),
  ]);

  const rpcPayload = buildRpcPayload(formData, uploadedFoto, uploadedDoc);
  const { data: pendaftaranId, error } = await supabase.rpc("submit_pendaftaran", rpcPayload);

  if (error) throw error;
  return pendaftaranId;
}

/**
 * Perbaiki & kirim ulang formulir saat status DITOLAK.
 * File berkas bersifat opsional jika calon anggota tidak mengganti file sebelumnya.
 */
export async function resubmitRegistration(formData, { pasFotoFile, dokumenFile } = {}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData?.session?.user?.id;
  if (!userId) throw new Error("Sesi login tidak ditemukan.");

  const uploadedFoto = pasFotoFile
    ? await uploadBerkasFile(userId, "PAS_FOTO", pasFotoFile)
    : null;
  const uploadedDoc = dokumenFile
    ? await uploadBerkasFile(userId, "DOKUMEN_IDENTITAS", dokumenFile)
    : null;

  const rpcPayload = buildRpcPayload(formData, uploadedFoto, uploadedDoc);
  const { data: pendaftaranId, error } = await supabase.rpc("resubmit_pendaftaran", rpcPayload);

  if (error) throw error;
  return pendaftaranId;
}
