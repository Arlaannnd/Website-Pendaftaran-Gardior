/**
 * Gardior FA — Backend Service: Dasbor Admin, Verifikasi, Pembayaran, Anggota, & Ekspor Excel/PDF
 */
import {
  supabase,
  getSignedBerkasUrl,
  buildWhatsAppUrl,
} from "./supabase-client.js";

/**
 * Ambil statistik dasbor admin (jumlah per status & per kelompok usia anggota).
 */
export async function getAdminDashboardStats() {
  const { data, error } = await supabase.rpc("admin_statistik_dashboard");
  if (error) throw error;
  return data;
}

/**
 * Ambil daftar pendaftar untuk Tab Pendaftar dengan filter status dan pencarian nama.
 */
export async function listPendaftar({ status = "ALL", search = "" } = {}) {
  let query = supabase
    .from("pendaftaran")
    .select(`
      id,
      pengguna_id,
      nama_lengkap,
      tempat_lahir,
      tanggal_lahir,
      jenis_kelamin,
      no_whatsapp,
      email,
      asal_sekolah,
      posisi_bermain,
      nama_wali,
      hubungan_wali,
      kontak_wali,
      status,
      alasan_penolakan,
      created_at,
      updated_at,
      anggota ( id, nomor_anggota, kelompok_usia, status_keanggotaan ),
      pembayaran ( id, tanggal_bayar, nominal )
    `)
    .order("created_at", { ascending: false });

  if (status && status !== "ALL") {
    query = query.eq("status", status);
  }

  const keyword = String(search || "").trim();
  if (keyword) {
    query = query.ilike("nama_lengkap", `%${keyword}%`);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/**
 * Ambil detail lengkap 1 pendaftar beserta berkas (dengan Signed URL 1 jam),
 * riwayat status, catatan_internal, pembayaran, dan data anggota.
 */
export async function getDetailPendaftar(pendaftaranId) {
  if (!pendaftaranId) throw new Error("ID pendaftaran wajib disediakan.");

  const [regRes, berkasRes, historyRes] = await Promise.all([
    supabase
      .from("pendaftaran")
      .select(`
        *,
        pembayaran (*),
        anggota (*)
      `)
      .eq("id", pendaftaranId)
      .single(),
    supabase
      .from("berkas")
      .select("*")
      .eq("pendaftaran_id", pendaftaranId),
    supabase
      .from("riwayat_status")
      .select("id, admin_id, status_lama, status_baru, catatan, changed_at")
      .eq("pendaftaran_id", pendaftaranId)
      .order("changed_at", { ascending: false }),
  ]);

  if (regRes.error) throw regRes.error;
  if (berkasRes.error) throw berkasRes.error;
  if (historyRes.error) throw historyRes.error;

  const berkas = await Promise.all(
    (berkasRes.data || []).map(async (item) => ({
      ...item,
      signedUrl: await getSignedBerkasUrl(item.storage_path),
    }))
  );

  return {
    pendaftaran: regRes.data,
    berkas,
    riwayat: historyRes.data || [],
  };
}

/**
 * Verifikasi berkas pendaftar: SETUJUI atau TOLAK (wajib alasan penolakan).
 */
export async function verifikasiPendaftar(
  pendaftaranId,
  { aksi, alasanPenolakan = null, catatanInternal = null }
) {
  const { data: newStatus, error } = await supabase.rpc("admin_verifikasi_pendaftaran", {
    p_pendaftaran_id: pendaftaranId,
    p_aksi: aksi,
    p_alasan_penolakan: alasanPenolakan,
    p_catatan_internal: catatanInternal,
  });

  if (error) throw error;
  return newStatus;
}

/**
 * Tandai status SUDAH_DIHUBUNGI dan hasilkan URL https://wa.me/{no_wa}.
 */
export async function hubungiPendaftarViaWA(pendaftaranId, { pesanTemplate, catatan } = {}) {
  const { data: waBaseUrl, error } = await supabase.rpc("admin_tandai_dihubungi", {
    p_pendaftaran_id: pendaftaranId,
    p_catatan: catatan || null,
  });

  if (error) throw error;

  if (!pesanTemplate) return waBaseUrl;
  const phone = waBaseUrl.replace("https://wa.me/", "");
  return buildWhatsAppUrl(phone, pesanTemplate);
}

/**
 * Konfirmasi pembayaran manual -> status SELESAI & otomatis buat entri tabel anggota.
 */
export async function konfirmasiPembayaran(
  pendaftaranId,
  { tanggalBayar, nominal, catatan = null, kelompokUsia = null }
) {
  const { data, error } = await supabase.rpc("admin_konfirmasi_pembayaran", {
    p_pendaftaran_id: pendaftaranId,
    p_tanggal_bayar: tanggalBayar || new Date().toISOString().slice(0, 10),
    p_nominal: Number(nominal),
    p_catatan: catatan,
    p_kelompok_usia: kelompokUsia,
  });

  if (error) throw error;
  return data;
}

/**
 * Ambil daftar anggota resmi dengan filter kelompok usia, status, pencarian, dan pagination.
 */
export async function listAnggota({
  kelompokUsia = "all",
  statusKeanggotaan = "all",
  search = "",
  page = 0,
  pageSize = 10,
} = {}) {
  const from = page * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("anggota")
    .select(
      `
      id,
      nomor_anggota,
      kelompok_usia,
      tanggal_bergabung,
      status_keanggotaan,
      pendaftaran!inner (
        id,
        nama_lengkap,
        tempat_lahir,
        tanggal_lahir,
        jenis_kelamin,
        no_whatsapp,
        email,
        asal_sekolah,
        posisi_bermain,
        nama_wali,
        kontak_wali
      )
    `,
      { count: "exact" }
    )
    .order("tanggal_bergabung", { ascending: false })
    .range(from, to);

  if (kelompokUsia && kelompokUsia !== "all") {
    query = query.eq("kelompok_usia", kelompokUsia);
  }
  if (statusKeanggotaan && statusKeanggotaan !== "all") {
    query = query.eq("status_keanggotaan", statusKeanggotaan);
  }

  const keyword = String(search || "").trim();
  if (keyword) {
    query = query.ilike("pendaftaran.nama_lengkap", `%${keyword}%`);
  }

  const { data, count, error } = await query;
  if (error) throw error;

  return {
    items: data || [],
    total: count || 0,
    hasMore: (count || 0) > to + 1,
  };
}

/**
 * Ubah status keanggotaan ('AKTIF' / 'NONAKTIF') atau kelompok usia anggota.
 */
export async function updateAnggota(anggotaId, updates) {
  const allowed = {};
  if (updates.status_keanggotaan) allowed.status_keanggotaan = updates.status_keanggotaan;
  if (updates.kelompok_usia) allowed.kelompok_usia = updates.kelompok_usia;

  const { data, error } = await supabase
    .from("anggota")
    .update(allowed)
    .eq("id", anggotaId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Normalisasi baris data anggota untuk keperluan ekspor Excel / PDF.
 */
function mapAnggotaForExport(anggotaList) {
  return (anggotaList || []).map((item, idx) => {
    const p = item.pendaftaran || {};
    return {
      No: idx + 1,
      "Nomor Anggota": item.nomor_anggota,
      "Nama Lengkap": p.nama_lengkap || "-",
      "Kelompok Usia": item.kelompok_usia,
      "Posisi Bermain": p.posisi_bermain || "-",
      "Asal Sekolah": p.asal_sekolah || "-",
      "No. WhatsApp": p.no_whatsapp || "-",
      "Nama Wali": p.nama_wali || "-",
      "Kontak Wali": p.kontak_wali || "-",
      "Tanggal Bergabung": item.tanggal_bergabung,
      Status: item.status_keanggotaan,
    };
  });
}

/**
 * Ekspor data anggota ke file Excel (.xlsx) menggunakan SheetJS via CDN.
 */
export async function exportAnggotaToExcel(anggotaList, filename = "data-anggota-gardior-fa.xlsx") {
  const XLSX = await import("https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs");
  const rows = mapAnggotaForExport(anggotaList);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Anggota Gardior FA");
  XLSX.writeFile(workbook, filename);
}

/**
 * Ekspor data anggota ke file PDF menggunakan jsPDF via CDN.
 */
export async function exportAnggotaToPDF(anggotaList, filename = "data-anggota-gardior-fa.pdf") {
  const { jsPDF } = await import("https://esm.sh/jspdf@2.5.1");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const rows = mapAnggotaForExport(anggotaList);

  doc.setFontSize(14);
  doc.text("Daftar Anggota Resmi — Akademi Futsal Gardior FA", 14, 15);
  doc.setFontSize(9);
  doc.text(`Dicetak pada: ${new Date().toLocaleDateString("id-ID")}`, 14, 21);

  let y = 30;
  doc.setFont("helvetica", "bold");
  doc.text("No | No. Anggota | Nama Lengkap | Usia | Posisi | Sekolah | Status", 14, y);
  doc.setFont("helvetica", "normal");

  for (const row of rows) {
    y += 7;
    if (y > 190) {
      doc.addPage();
      y = 20;
    }
    const line = `${row.No}. ${row["Nomor Anggota"]} | ${row["Nama Lengkap"]} | ${row["Kelompok Usia"]} | ${row["Posisi Bermain"]} | ${row["Asal Sekolah"]} | ${row.Status}`;
    doc.text(line, 14, y);
  }

  doc.save(filename);
}
