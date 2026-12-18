/**
 * Gardior FA — Backend Service & Page Binder: Dasbor Admin, Verifikasi, Pembayaran, Anggota, & Ekspor Excel/PDF
 */
import {
  supabase,
  isSupabaseConfigured,
  getSignedBerkasUrl,
  buildWhatsAppUrl,
  requireAdmin,
  STATUS_META,
} from "./supabase-client.js";
import {
  showToast,
  escapeHtml,
  getInitials,
  formatDateIndo,
  calculateAgeYears,
  formatFileSize,
  getFriendlyErrorMessage,
} from "./ui.js";
import { bindLogoutTriggers } from "./auth.js";

/**
 * Ambil statistik dasbor admin (jumlah per status & per kelompok usia anggota).
 */
export async function getAdminDashboardStats() {
  const { data, error } = await supabase.rpc("admin_statistik_dashboard");
  if (error) throw error;
  return data;
}

function isAlreadyMember(item) {
  if (!item) return false;
  if (Array.isArray(item.anggota)) return item.anggota.length > 0;
  return Boolean(item.anggota?.id);
}

/**
 * Ambil daftar pendaftar untuk Tab Pendaftar dengan filter status dan pencarian nama.
 * Secara default mengecualikan pendaftar yang sudah terdaftar sebagai anggota resmi.
 */
export async function listPendaftar({ status = "ALL", search = "", excludeMembers = true } = {}) {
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
  const rows = data || [];
  return excludeMembers
    ? rows.filter((row) => !isAlreadyMember(row) && row.status !== "SELESAI")
    : rows;
}

/**
 * Ambil detail lengkap 1 pendaftar beserta berkas (Signed URL 1 jam), riwayat status, pembayaran, dan anggota.
 */
export async function getDetailPendaftar(pendaftaranId) {
  if (!pendaftaranId) throw new Error("ID pendaftaran wajib disediakan.");

  const [regRes, berkasRes, historyRes] = await Promise.all([
    supabase
      .from("pendaftaran")
      .select(`*, pembayaran (*), anggota (*)`)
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
      signedUrl: await getSignedBerkasUrl(item.storage_path).catch(() => null),
    }))
  );

  return {
    pendaftaran: regRes.data,
    berkas,
    riwayat: historyRes.data || [],
  };
}

/**
 * Ambil detail anggota resmi beserta pendaftaran & berkas (Signed URL).
 */
export async function getDetailAnggota(anggotaId) {
  if (!anggotaId) throw new Error("ID anggota wajib disediakan.");

  const { data: anggota, error } = await supabase
    .from("anggota")
    .select(`*, pendaftaran (*)`)
    .eq("id", anggotaId)
    .single();

  if (error) throw error;

  const { data: berkasRows, error: berkasErr } = await supabase
    .from("berkas")
    .select("*")
    .eq("pendaftaran_id", anggota.pendaftaran_id);

  if (berkasErr) throw berkasErr;

  const berkas = await Promise.all(
    (berkasRows || []).map(async (item) => ({
      ...item,
      signedUrl: await getSignedBerkasUrl(item.storage_path).catch(() => null),
    }))
  );

  return { anggota, pendaftaran: anggota.pendaftaran, berkas };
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
 * Hapus data anggota resmi dari tabel anggota.
 */
export async function deleteAnggota(anggotaId) {
  if (!anggotaId) throw new Error("ID anggota wajib disediakan.");

  const { error } = await supabase
    .from("anggota")
    .delete()
    .eq("id", anggotaId);

  if (error) throw error;
  return true;
}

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

/* ==========================================================================
 * PAGE BINDERS: admin-dashboard, admin-kelola-anggota, admin-lihat-berkas, admin-lihat-anggota
 * ========================================================================== */

const STATUS_UI_MAP = {
  MENUNGGU_VERIFIKASI: {
    tone: "amber",
    label: "Menunggu",
    badgeIcon: '<span class="ad-badge-dot" aria-hidden="true"></span>',
    nameIcon: "",
  },
  DISETUJUI: {
    tone: "cyan",
    label: "Disetujui",
    badgeIcon:
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>',
    nameIcon:
      '<span class="ad-name-icon ad-name-icon--cyan" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 2.4 3.4-.3 1 3.3 3 1.7-1 3.3 1 3.3-3 1.7-1 3.3-3.4-.3L12 22l-2.4-2.4-3.4.3-1-3.3-3-1.7 1-3.3-1-3.3 3-1.7 1-3.3 3.4.3z" /><polyline points="9 12 11 14 15 10" /></svg></span>',
  },
  SUDAH_DIHUBUNGI: {
    tone: "blue",
    label: "Sudah Dihubungi",
    badgeIcon:
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>',
    nameIcon:
      '<span class="ad-name-icon ad-name-icon--blue" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><line x1="8" y1="9" x2="16" y2="9" /><line x1="8" y1="13" x2="13" y2="13" /></svg></span>',
  },
  SELESAI: {
    tone: "green",
    label: "Selesai",
    badgeIcon:
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>',
    nameIcon: "",
  },
  DITOLAK: {
    tone: "red",
    label: "Ditolak",
    badgeIcon:
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><line x1="6" y1="6" x2="18" y2="18" /></svg>',
    nameIcon: "",
  },
};

const FILTER_TO_DB = {
  all: "ALL",
  menunggu: "MENUNGGU_VERIFIKASI",
  disetujui: "DISETUJUI",
  dihubungi: "SUDAH_DIHUBUNGI",
  selesai: "SELESAI",
  ditolak: "DITOLAK",
};

function ensurePaymentModal() {
  let modal = document.getElementById("adPayModal");
  if (modal) return modal;

  modal = document.createElement("div");
  modal.id = "adPayModal";
  modal.className = "modal-backdrop hidden";
  modal.innerHTML = `
    <div class="modal-card">
      <button type="button" class="modal-close" id="adPayClose" aria-label="Tutup">&times;</button>
      <div class="modal-header">
        <h2 class="modal-title">Konfirmasi Pembayaran</h2>
        <p class="modal-subtitle" id="adPaySubtitle">Catat pembayaran manual untuk mengaktifkan status anggota.</p>
      </div>
      <form id="adPayForm" class="modal-form">
        <div class="form-group">
          <label for="adPayTanggal">Tanggal Bayar</label>
          <input type="date" id="adPayTanggal" required />
        </div>
        <div class="form-group">
          <label for="adPayNominal">Nominal Pembayaran (Rp)</label>
          <input type="number" id="adPayNominal" min="1000" step="1000" value="50000" required />
        </div>
        <div class="form-group">
          <label for="adPayKelompok">Kelompok Usia (opsional, otomatis dari tgl lahir jika kosong)</label>
          <select id="adPayKelompok">
            <option value="">Otomatis dari tanggal lahir</option>
            <option value="U-9">U-9</option>
            <option value="U-11">U-11</option>
            <option value="U-13">U-13</option>
            <option value="U-17">U-17</option>
          </select>
        </div>
        <div class="form-group">
          <label for="adPayCatatan">Catatan Pembayaran (opsional)</label>
          <input type="text" id="adPayCatatan" placeholder="cth. Transfer BCA lunas pendaftaran" />
        </div>
        <button type="submit" class="btn btn-primary btn-full" id="adPaySubmit">Simpan &amp; Aktifkan Anggota</button>
      </form>
    </div>
  `;
  document.body.appendChild(modal);
  document.getElementById("adPayClose").addEventListener("click", () => modal.classList.add("hidden"));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.add("hidden");
  });
  return modal;
}

async function initAdminDashboardPage() {
  const listEl = document.getElementById("adApplicantList");
  if (!listEl) return;

  const searchInput = document.getElementById("adSearchInput");
  const emptyState = document.getElementById("adEmptyState");
  const filterBtns = document.querySelectorAll(".ad-filter-pill");

  let activeFilter = "all";
  let allApplicants = [];

  async function refreshDashboard() {
    try {
      const [stats, activeRows] = await Promise.all([
        getAdminDashboardStats(),
        listPendaftar({ status: "ALL", search: "", excludeMembers: true }),
      ]);

      const counts = {
        MENUNGGU_VERIFIKASI: 0,
        DISETUJUI: 0,
        SUDAH_DIHUBUNGI: 0,
        SELESAI: 0,
        DITOLAK: 0,
      };
      for (const row of activeRows) {
        if (counts[row.status] !== undefined) counts[row.status] += 1;
      }

      const targetStatus = FILTER_TO_DB[activeFilter] || "ALL";
      const keyword = String(searchInput?.value || "").trim().toLowerCase();
      allApplicants = activeRows.filter((row) => {
        const matchStatus = targetStatus === "ALL" || row.status === targetStatus;
        const matchName = !keyword || String(row.nama_lengkap || "").toLowerCase().includes(keyword);
        return matchStatus && matchName;
      });

      document.getElementById("countMenunggu").textContent = counts.MENUNGGU_VERIFIKASI;
      document.getElementById("countDisetujui").textContent = counts.DISETUJUI;
      document.getElementById("countDihubungi").textContent = counts.SUDAH_DIHUBUNGI;
      document.getElementById("countSelesai").textContent = counts.SELESAI;
      document.getElementById("countDitolak").textContent = counts.DITOLAK;
      document.getElementById("adTabPendaftarCount").textContent = activeRows.length;
      document.getElementById("adSummaryTotal").textContent = `${activeRows.length} Pendaftar`;
      document.getElementById("adTabAnggotaCount").textContent = stats.total_anggota ?? 0;

      renderApplicants();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err));
    }
  }

  function getActionsClass(item) {
    if (item.status === "SELESAI") return "ad-actions ad-actions--stack";
    if (item.status === "DITOLAK") return "ad-actions ad-actions--rejected";
    return "ad-actions";
  }

  function renderActions(item) {
    const eyeIcon =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>';
    const chatIcon =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><line x1="8" y1="9" x2="16" y2="9" /><line x1="8" y1="13" x2="13" y2="13" /></svg>';
    const checkCircleIcon =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>';

    if (item.status === "MENUNGGU_VERIFIKASI") {
      return `<a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft ad-btn-soft--wide">Lihat Berkas</a>`;
    }
    if (item.status === "DITOLAK") {
      return `
        <span class="ad-archive-note">Arsip riwayat</span>
        <a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft">${eyeIcon}Lihat</a>
      `;
    }
    if (item.status === "DISETUJUI") {
      return `
        <button type="button" class="ad-btn ad-btn-wa" data-action="wa" data-id="${item.id}">Hubungi WA</button>
        <a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft">Lihat</a>
        <button type="button" class="ad-btn ad-btn-primary" data-action="confirm-pay" data-id="${item.id}">Konfirmasi Pembayaran</button>
      `;
    }
    if (item.status === "SUDAH_DIHUBUNGI") {
      return `
        <button type="button" class="ad-btn ad-btn-wa" data-action="wa-resend" data-id="${item.id}">${chatIcon}Hubungi Ulang WA</button>
        <a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft">${eyeIcon}Lihat</a>
        <button type="button" class="ad-btn ad-btn-primary" data-action="confirm-pay" data-id="${item.id}">${checkCircleIcon}Konfirmasi Pembayaran</button>
      `;
    }
    if (item.status === "SELESAI") {
      const anggotaId = item.anggota?.[0]?.id || item.anggota?.id || "";
      return `
        ${
          anggotaId
            ? `<a href="admin-lihat-anggota.html?id=${anggotaId}" class="ad-btn ad-btn-primary">Lihat Anggota</a>`
            : ""
        }
        <a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft">${eyeIcon}Lihat Berkas</a>
      `;
    }
    return "";
  }

  function renderApplicants() {
    listEl.innerHTML = "";
    emptyState.classList.toggle("hidden", allApplicants.length > 0);

    for (const item of allApplicants) {
      const meta = STATUS_UI_MAP[item.status] || { tone: "blue", label: item.status, badgeIcon: "", nameIcon: "" };
      const rejectionHtml =
        item.status === "DITOLAK" && item.alasan_penolakan
          ? `
            <div class="ad-rejection-box">
              <span class="ad-rejection-label">Alasan Penolakan:</span>
              <span class="ad-rejection-reason">${escapeHtml(item.alasan_penolakan)}</span>
            </div>
          `
          : "";
      const card = document.createElement("article");
      card.className = "ad-card";
      card.innerHTML = `
        <div class="ad-card-left">
          <div class="ad-avatar ad-avatar-${meta.tone}">${escapeHtml(getInitials(item.nama_lengkap))}</div>
          <div class="ad-info">
            <div class="ad-name-row">
              <div class="ad-name-group">
                <span class="ad-name">${escapeHtml(item.nama_lengkap)}</span>
                ${meta.nameIcon || ""}
              </div>
              <span class="ad-badge ad-badge-${meta.tone}">${meta.badgeIcon || ""}${escapeHtml(meta.label)}</span>
            </div>
            <p class="ad-meta">
              Tgl daftar: ${formatDateIndo(item.created_at)}${item.posisi_bermain ? ` &middot; ${escapeHtml(item.posisi_bermain)}` : ""}
            </p>
          </div>
        </div>
        ${rejectionHtml}
        <div class="${getActionsClass(item)}">${renderActions(item)}</div>
      `;
      listEl.appendChild(card);
    }
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      filterBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      refreshDashboard();
    });
  });

  let searchTimer = null;
  searchInput?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(refreshDashboard, 250);
  });

  const payModal = ensurePaymentModal();
  const payForm = document.getElementById("adPayForm");
  let activePayApplicant = null;

  payForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activePayApplicant) return;

    const btn = document.getElementById("adPaySubmit");
    btn.disabled = true;
    try {
      const res = await konfirmasiPembayaran(activePayApplicant.id, {
        tanggalBayar: document.getElementById("adPayTanggal").value,
        nominal: document.getElementById("adPayNominal").value,
        kelompokUsia: document.getElementById("adPayKelompok").value || null,
        catatan: document.getElementById("adPayCatatan").value.trim(),
      });
      payModal.classList.add("hidden");
      showToast(`Pembayaran dikonfirmasi! Nomor anggota: ${res.nomor_anggota}. Data dipindahkan ke tab Anggota.`);
      await refreshDashboard();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err));
    } finally {
      btn.disabled = false;
    }
  });

  listEl.addEventListener("click", async (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    const id = actionBtn.dataset.id;
    const item = allApplicants.find((a) => a.id === id);
    if (!item) return;

    if (actionBtn.dataset.action === "wa") {
      try {
        const waUrl = await hubungiPendaftarViaWA(item.id, {
          pesanTemplate: `Halo, kami Admin Gardior FA mengonfirmasi pendaftaran atas nama ${item.nama_lengkap}.`,
        });
        window.open(waUrl, "_blank", "noopener");
        showToast(`Status ${item.nama_lengkap} diperbarui menjadi Sudah Dihubungi.`);
        await refreshDashboard();
      } catch (err) {
        showToast(getFriendlyErrorMessage(err));
      }
    } else if (actionBtn.dataset.action === "wa-resend") {
      const waUrl = buildWhatsAppUrl(
        item.no_whatsapp,
        `Halo, kami Admin Gardior FA menindaklanjuti pendaftaran atas nama ${item.nama_lengkap}.`
      );
      if (!waUrl) {
        showToast("Nomor WhatsApp pendaftar tidak tersedia.");
        return;
      }
      window.open(waUrl, "_blank", "noopener");
    } else if (actionBtn.dataset.action === "confirm-pay") {
      activePayApplicant = item;
      document.getElementById("adPaySubtitle").textContent = `Konfirmasi pembayaran untuk ${item.nama_lengkap}.`;
      document.getElementById("adPayTanggal").value = new Date().toISOString().slice(0, 10);
      payModal.classList.remove("hidden");
    }
  });

  await refreshDashboard();
}

async function initAdminKelolaAnggotaPage() {
  const memberListEl = document.getElementById("akMemberList");
  if (!memberListEl) return;

  const searchInput = document.getElementById("akSearchInput");
  const emptyState = document.getElementById("akEmptyState");
  const filterBtns = document.querySelectorAll(".ak-filter-pill");
  const showingText = document.getElementById("akShowingText");
  const loadMoreBtn = document.getElementById("akLoadMoreBtn");
  const loadMoreWrap = document.getElementById("akLoadMoreWrap");
  const exportBtn = document.getElementById("akExportBtn");

  const ageToneMap = { "U-9": "amber", "U-11": "cyan", "U-13": "green", "U-17": "purple" };
  let activeAge = "all";
  let currentPage = 0;
  const pageSize = 8;
  let loadedMembers = [];

  async function refreshStats() {
    try {
      const [stats, activePendaftar] = await Promise.all([
        getAdminDashboardStats(),
        listPendaftar({ status: "ALL", search: "", excludeMembers: true }),
      ]);
      document.querySelector(".ad-tab .ad-tab-count").textContent = activePendaftar.length;
      document.getElementById("akTabAnggotaCount").textContent = stats.total_anggota ?? 0;
      document.getElementById("akCountAll").textContent = stats.total_anggota ?? 0;
      document.getElementById("akCountU9").textContent = stats.anggota_u9 ?? 0;
      document.getElementById("akCountU11").textContent = stats.anggota_u11 ?? 0;
      document.getElementById("akCountU13").textContent = stats.anggota_u13 ?? 0;
      document.getElementById("akCountU17").textContent = stats.anggota_u17 ?? 0;
    } catch (_) {}
  }

  async function loadMembers(append = false) {
    try {
      const res = await listAnggota({
        kelompokUsia: activeAge,
        search: searchInput.value,
        page: currentPage,
        pageSize,
      });

      loadedMembers = append ? [...loadedMembers, ...res.items] : res.items;
      emptyState.classList.toggle("hidden", loadedMembers.length > 0);
      memberListEl.innerHTML = loadedMembers
        .map((m) => {
          const p = m.pendaftaran || {};
          const tone = ageToneMap[m.kelompok_usia] || "green";
          return `
            <article class="ad-card">
              <div class="ad-card-left">
                <div class="ad-avatar ad-avatar-${tone}">${escapeHtml(getInitials(p.nama_lengkap))}</div>
                <div class="ad-info">
                  <div class="ad-name-row">
                    <span class="ad-name">${escapeHtml(p.nama_lengkap)}</span>
                    <span class="ad-badge ad-badge-${tone}">${escapeHtml(m.kelompok_usia)}</span>
                  </div>
                  <p class="ad-meta">${escapeHtml(m.nomor_anggota)} &middot; Gabung ${formatDateIndo(m.tanggal_bergabung)}</p>
                </div>
              </div>
              <div class="ad-actions">
                <a href="admin-lihat-anggota.html?id=${m.id}" class="ad-btn ak-btn-view">Lihat Anggota</a>
              </div>
            </article>
          `;
        })
        .join("");

      if (res.total === 0) {
        loadMoreWrap.classList.add("hidden");
      } else {
        loadMoreWrap.classList.remove("hidden");
        showingText.textContent = `Menampilkan ${loadedMembers.length} dari ${res.total} anggota`;
        loadMoreBtn.classList.toggle("hidden", !res.hasMore);
      }
    } catch (err) {
      showToast(getFriendlyErrorMessage(err));
    }
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeAge = btn.dataset.age;
      currentPage = 0;
      filterBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      loadMembers(false);
    });
  });

  let searchTimer = null;
  searchInput?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentPage = 0;
      loadMembers(false);
    }, 250);
  });

  loadMoreBtn?.addEventListener("click", () => {
    currentPage += 1;
    loadMembers(true);
  });

  exportBtn?.addEventListener("click", async () => {
    try {
      const { items } = await listAnggota({ kelompokUsia: activeAge, page: 0, pageSize: 1000 });
      await exportAnggotaToExcel(items);
      showToast(`Data ${items.length} anggota berhasil diunduh (Excel)!`);
    } catch (err) {
      showToast(getFriendlyErrorMessage(err));
    }
  });

  await Promise.all([refreshStats(), loadMembers(false)]);
}

function bindDocumentPreviewAndDownload({ fotoRow, docRow, previewAttr, downloadAttr, modalPrefix }) {
  const previewModal = document.getElementById(`${modalPrefix}PreviewModal`);
  const previewTitle = document.getElementById(`${modalPrefix}PreviewTitle`);
  const previewSub = document.getElementById(`${modalPrefix}PreviewSub`);
  const previewStage = document.getElementById(`${modalPrefix}PreviewStage`);
  const previewClose = document.getElementById(`${modalPrefix}PreviewClose`);

  document.querySelectorAll(`[${previewAttr}]`).forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.getAttribute(previewAttr);
      const row = kind === "foto" ? fotoRow : docRow;
      previewTitle.textContent = kind === "foto" ? "Pas Foto Calon Siswa (3×4)" : "KK / KIA / Akta Kelahiran";
      previewSub.textContent = row ? row.storage_path.split("/").pop() : "Berkas tidak tersedia";

      if (!row?.signedUrl) {
        previewStage.innerHTML = `<p style="color:var(--text-secondary);font-size:13px;">Berkas belum tersedia di Storage.</p>`;
      } else if (row.mime_type === "application/pdf") {
        previewStage.innerHTML = `
          <iframe src="${row.signedUrl}" title="Pratinjau PDF" style="width:100%;height:340px;border:1px solid #e2e8f0;border-radius:10px;"></iframe>
          <a href="${row.signedUrl}" target="_blank" rel="noopener" class="btn btn-primary" style="font-size:13px;">Buka PDF di Tab Baru</a>
        `;
      } else {
        previewStage.innerHTML = `<img src="${row.signedUrl}" alt="Pratinjau Berkas" />`;
      }
      previewModal.classList.remove("hidden");
    });
  });

  document.querySelectorAll(`[${downloadAttr}]`).forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.getAttribute(downloadAttr).includes("foto") ? fotoRow : docRow;
      if (!kind?.signedUrl) {
        showToast("URL unduhan berkas belum tersedia.");
        return;
      }
      const a = document.createElement("a");
      a.href = kind.signedUrl;
      a.download = kind.storage_path.split("/").pop();
      a.target = "_blank";
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });
  });

  previewClose?.addEventListener("click", () => previewModal.classList.add("hidden"));
  previewModal?.addEventListener("click", (e) => {
    if (e.target === previewModal) previewModal.classList.add("hidden");
  });
}

async function initAdminDetailBerkasPage() {
  const detailPage = document.querySelector(".page-admin-detail");
  if (!detailPage || detailPage.classList.contains("page-admin-member-detail")) return;

  const params = new URLSearchParams(window.location.search);
  const pendaftaranId = params.get("id");
  if (!pendaftaranId) {
    showToast("ID pendaftar tidak ditemukan di URL.");
    return;
  }

  try {
    const { pendaftaran: reg, berkas } = await getDetailPendaftar(pendaftaranId);
    const age = calculateAgeYears(reg.tanggal_lahir);

    document.getElementById("albAvatar").textContent = getInitials(reg.nama_lengkap);
    document.getElementById("albName").textContent = reg.nama_lengkap;
    document.getElementById("albMeta").innerHTML = `${age !== null ? `${age} Tahun` : ""} &middot; <span class="profil-meta-blue">${escapeHtml(reg.posisi_bermain)}</span>`;

    const infoVals = document.querySelectorAll(".profil-info-grid .profil-info-val");
    if (infoVals[0]) infoVals[0].textContent = reg.jenis_kelamin;
    if (infoVals[1]) infoVals[1].textContent = `${reg.tempat_lahir}, ${formatDateIndo(reg.tanggal_lahir)}${age !== null ? ` (${age} Tahun)` : ""}`;
    if (infoVals[2]) infoVals[2].textContent = reg.asal_sekolah;
    if (infoVals[3]) infoVals[3].textContent = reg.posisi_bermain;
    if (infoVals[4]) infoVals[4].textContent = reg.alamat;

    const ortuVals = document.querySelectorAll(".profil-info-list .profil-info-val");
    if (ortuVals[0]) ortuVals[0].textContent = reg.nama_wali;
    const waliTag = document.querySelector(".profil-info-list .profil-tag-gray");
    if (waliTag) waliTag.textContent = String(reg.hubungan_wali || "WALI").toUpperCase();
    if (ortuVals[1]) ortuVals[1].textContent = reg.kontak_wali;
    if (ortuVals[2]) ortuVals[2].textContent = reg.email_wali || "-";

    const fotoRow = berkas.find((b) => b.jenis_berkas === "PAS_FOTO");
    const docRow = berkas.find((b) => b.jenis_berkas === "DOKUMEN_IDENTITAS");

    if (fotoRow) {
      document.getElementById("albFotoName").textContent = fotoRow.storage_path.split("/").pop();
      const metaSubs = document.querySelectorAll(".alb-doc-sub");
      const metaTimes = document.querySelectorAll(".alb-doc-time");
      if (metaSubs[0]) metaSubs[0].textContent = `${formatFileSize(fotoRow.ukuran_file)} · ${fotoRow.mime_type}`;
      if (metaTimes[0]) metaTimes[0].textContent = `Diunggah: ${formatDateIndo(fotoRow.created_at, true)}`;
    }
    if (docRow) {
      document.getElementById("albKkName").textContent = docRow.storage_path.split("/").pop();
      const metaSubs = document.querySelectorAll(".alb-doc-sub");
      const metaTimes = document.querySelectorAll(".alb-doc-time");
      if (metaSubs[1]) metaSubs[1].textContent = `${formatFileSize(docRow.ukuran_file)} · ${docRow.mime_type}`;
      if (metaTimes[1]) metaTimes[1].textContent = `Diunggah: ${formatDateIndo(docRow.created_at, true)}`;
    }

    const noteArea = document.getElementById("albAdminNote");
    if (noteArea) noteArea.value = reg.catatan_internal || reg.alasan_penolakan || "";

    const statusBadge = document.getElementById("albStatusBadge");
    const statusText = document.getElementById("albStatusText");
    const docBadges = document.querySelectorAll("[data-doc-badge]");
    const decisionRow = document.querySelector(".alb-decision-row");

    function renderBadgeState(status) {
      statusBadge.classList.remove("alb-status-pending", "alb-status-approved", "alb-status-rejected");
      statusText.textContent = STATUS_META[status]?.label || status;
      if (status === "DITOLAK") {
        statusBadge.classList.add("alb-status-rejected");
        docBadges.forEach((b) => {
          b.classList.remove("is-valid");
          b.classList.add("is-revise");
          b.querySelector("span").textContent = "Perlu Revisi";
        });
      } else if (status === "MENUNGGU_VERIFIKASI") {
        statusBadge.classList.add("alb-status-pending");
      } else {
        statusBadge.classList.add("alb-status-approved");
        docBadges.forEach((b) => {
          b.classList.remove("is-revise");
          b.classList.add("is-valid");
          b.querySelector("span").textContent = "Tervalidasi";
        });
      }

      if (decisionRow && (status === "SUDAH_DIHUBUNGI" || status === "SELESAI")) {
        decisionRow.remove();
      }
    }

    renderBadgeState(reg.status);

    bindDocumentPreviewAndDownload({
      fotoRow,
      docRow,
      previewAttr: "data-preview",
      downloadAttr: "data-download",
      modalPrefix: "alb",
    });

    const btnApprove = document.getElementById("albBtnApprove");
    const btnRevisi = document.getElementById("albBtnRevisi");
    const confirmModal = document.getElementById("albConfirmModal");
    const confirmClose = document.getElementById("albConfirmClose");
    const confirmCancel = document.getElementById("albConfirmCancel");
    const confirmSubmit = document.getElementById("albConfirmSubmit");
    const confirmIcon = document.getElementById("albConfirmIcon");
    const confirmTitle = document.getElementById("albConfirmTitle");
    const confirmSub = document.getElementById("albConfirmSub");
    const confirmDesc = document.getElementById("albConfirmDesc");
    const confirmNotePreview = document.getElementById("albConfirmNotePreview");

    let pendingDecision = null;

    const closeConfirmModal = () => {
      confirmModal?.classList.add("hidden");
      pendingDecision = null;
    };

    function openConfirmModal(mode, reason = "") {
      pendingDecision = { mode, reason };
      const safeName = escapeHtml(reg.nama_lengkap);

      if (mode === "approve") {
        confirmIcon.className = "ala-confirm-icon alb-confirm-icon--approve";
        confirmIcon.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>`;
        confirmTitle.textContent = "Konfirmasi Setujui Berkas";
        confirmSub.textContent = "Berkas pendaftar akan dinyatakan valid";
        confirmDesc.innerHTML = `Apakah Anda yakin ingin menyetujui berkas pendaftaran atas nama <strong>${safeName}</strong>?`;
        confirmNotePreview?.classList.add("hidden");
        confirmSubmit.className = "alb-btn-confirm-approve";
        confirmSubmit.textContent = "Ya, Setujui Berkas";
      } else {
        confirmIcon.className = "ala-confirm-icon";
        confirmIcon.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>`;
        confirmTitle.textContent = "Konfirmasi Minta Revisi";
        confirmSub.textContent = "Pendaftar akan diminta memperbaiki berkas";
        confirmDesc.innerHTML = `Apakah Anda yakin ingin meminta revisi berkas untuk <strong>${safeName}</strong> dengan catatan berikut?`;
        if (confirmNotePreview) {
          confirmNotePreview.textContent = reason;
          confirmNotePreview.classList.remove("hidden");
        }
        confirmSubmit.className = "ala-btn-confirm-delete";
        confirmSubmit.textContent = "Ya, Kirim Revisi";
      }

      confirmSubmit.disabled = false;
      confirmModal?.classList.remove("hidden");
    }

    confirmClose?.addEventListener("click", closeConfirmModal);
    confirmCancel?.addEventListener("click", closeConfirmModal);
    confirmModal?.addEventListener("click", (e) => {
      if (e.target === confirmModal) closeConfirmModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && confirmModal && !confirmModal.classList.contains("hidden")) {
        closeConfirmModal();
      }
    });

    btnApprove?.addEventListener("click", () => {
      openConfirmModal("approve");
    });

    btnRevisi?.addEventListener("click", () => {
      const reason = noteArea?.value.trim();
      if (!reason) {
        showToast("Isi Catatan Verifikasi Admin sebagai alasan penolakan/revisi terlebih dahulu.");
        noteArea?.focus();
        return;
      }
      openConfirmModal("revisi", reason);
    });

    confirmSubmit?.addEventListener("click", async () => {
      if (!pendingDecision) return;
      const { mode, reason } = pendingDecision;
      const defaultText = confirmSubmit.textContent;
      confirmSubmit.disabled = true;
      confirmSubmit.textContent = "Memproses...";

      if (mode === "approve") {
        if (btnApprove) btnApprove.disabled = true;
        try {
          const newStatus = await verifikasiPendaftar(reg.id, {
            aksi: "SETUJUI",
            catatanInternal: noteArea?.value.trim() || null,
          });
          closeConfirmModal();
          renderBadgeState(newStatus);
          showToast("Berkas pendaftar berhasil disetujui! Mengalihkan ke dasbor...");
          setTimeout(() => {
            window.location.replace("admin-dashboard.html");
          }, 700);
        } catch (err) {
          showToast(getFriendlyErrorMessage(err));
          confirmSubmit.disabled = false;
          confirmSubmit.textContent = defaultText;
          if (btnApprove) btnApprove.disabled = false;
        }
      } else {
        if (btnRevisi) btnRevisi.disabled = true;
        try {
          const newStatus = await verifikasiPendaftar(reg.id, {
            aksi: "TOLAK",
            alasanPenolakan: reason,
            catatanInternal: reason,
          });
          closeConfirmModal();
          renderBadgeState(newStatus);
          showToast("Permintaan revisi berkas telah dikirim ke pendaftar.");
        } catch (err) {
          showToast(getFriendlyErrorMessage(err));
          confirmSubmit.disabled = false;
          confirmSubmit.textContent = defaultText;
        } finally {
          if (btnRevisi) btnRevisi.disabled = false;
        }
      }
    });
  } catch (err) {
    showToast(getFriendlyErrorMessage(err));
  }
}

async function initAdminDetailAnggotaPage() {
  const memberPage = document.querySelector(".page-admin-member-detail");
  if (!memberPage) return;

  const params = new URLSearchParams(window.location.search);
  const anggotaId = params.get("id");
  if (!anggotaId) {
    showToast("ID anggota tidak ditemukan di URL.");
    return;
  }

  try {
    const { anggota, pendaftaran: reg, berkas } = await getDetailAnggota(anggotaId);
    const age = calculateAgeYears(reg.tanggal_lahir);

    document.getElementById("alaAvatar").textContent = getInitials(reg.nama_lengkap);
    document.getElementById("alaName").textContent = reg.nama_lengkap;
    document.getElementById("alaMeta").innerHTML = `${escapeHtml(anggota.nomor_anggota)} &middot; Kelompok ${escapeHtml(anggota.kelompok_usia)} &middot; <span class="profil-meta-blue">${escapeHtml(reg.posisi_bermain)}</span>`;

    const infoVals = document.querySelectorAll(".profil-info-grid .profil-info-val");
    if (infoVals[0]) infoVals[0].textContent = reg.jenis_kelamin;
    if (infoVals[1]) infoVals[1].textContent = `${reg.tempat_lahir}, ${formatDateIndo(reg.tanggal_lahir)}${age !== null ? ` (${age} Tahun)` : ""}`;
    document.getElementById("alaSekolah").textContent = reg.asal_sekolah;
    document.getElementById("alaPosisi").textContent = reg.posisi_bermain;
    if (infoVals[4]) infoVals[4].textContent = reg.alamat;

    const ortuVals = document.querySelectorAll(".profil-info-list .profil-info-val");
    if (ortuVals[0]) ortuVals[0].textContent = reg.nama_wali;
    const waliTag = document.querySelector(".profil-info-list .profil-tag-gray");
    if (waliTag) waliTag.textContent = String(reg.hubungan_wali || "WALI").toUpperCase();
    if (ortuVals[1]) ortuVals[1].textContent = reg.kontak_wali;
    if (ortuVals[2]) ortuVals[2].textContent = reg.email_wali || "-";

    const fotoRow = berkas.find((b) => b.jenis_berkas === "PAS_FOTO");
    const docRow = berkas.find((b) => b.jenis_berkas === "DOKUMEN_IDENTITAS");

    if (fotoRow) {
      document.getElementById("alaFotoName").textContent = fotoRow.storage_path.split("/").pop();
      const metaSubs = document.querySelectorAll(".alb-doc-sub");
      const metaTimes = document.querySelectorAll(".alb-doc-time");
      if (metaSubs[0]) metaSubs[0].textContent = `${formatFileSize(fotoRow.ukuran_file)} · ${fotoRow.mime_type}`;
      if (metaTimes[0]) metaTimes[0].textContent = `Diunggah: ${formatDateIndo(fotoRow.created_at, true)}`;
    }
    if (docRow) {
      document.getElementById("alaKkName").textContent = docRow.storage_path.split("/").pop();
      const metaSubs = document.querySelectorAll(".alb-doc-sub");
      const metaTimes = document.querySelectorAll(".alb-doc-time");
      if (metaSubs[1]) metaSubs[1].textContent = `${formatFileSize(docRow.ukuran_file)} · ${docRow.mime_type}`;
      if (metaTimes[1]) metaTimes[1].textContent = `Diunggah: ${formatDateIndo(docRow.created_at, true)}`;
    }

    bindDocumentPreviewAndDownload({
      fotoRow,
      docRow,
      previewAttr: "data-ala-preview",
      downloadAttr: "data-ala-download",
      modalPrefix: "ala",
    });

    const btnDelete = document.getElementById("alaBtnDelete");
    const deleteModal = document.getElementById("alaDeleteModal");
    const deleteClose = document.getElementById("alaDeleteClose");
    const deleteCancel = document.getElementById("alaDeleteCancel");
    const deleteConfirm = document.getElementById("alaDeleteConfirm");
    const deleteMemberName = document.getElementById("alaDeleteMemberName");
    const deleteMemberNo = document.getElementById("alaDeleteMemberNo");

    if (deleteMemberName) deleteMemberName.textContent = reg.nama_lengkap;
    if (deleteMemberNo) deleteMemberNo.textContent = anggota.nomor_anggota || "-";

    const closeDeleteModal = () => deleteModal?.classList.add("hidden");

    btnDelete?.addEventListener("click", () => {
      deleteModal?.classList.remove("hidden");
    });
    deleteClose?.addEventListener("click", closeDeleteModal);
    deleteCancel?.addEventListener("click", closeDeleteModal);
    deleteModal?.addEventListener("click", (e) => {
      if (e.target === deleteModal) closeDeleteModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && deleteModal && !deleteModal.classList.contains("hidden")) {
        closeDeleteModal();
      }
    });

    deleteConfirm?.addEventListener("click", async () => {
      const defaultText = deleteConfirm.textContent;
      deleteConfirm.disabled = true;
      deleteConfirm.textContent = "Menghapus...";
      try {
        await deleteAnggota(anggota.id);
        closeDeleteModal();
        showToast(`Anggota ${reg.nama_lengkap} berhasil dihapus.`);
        setTimeout(() => {
          window.location.replace("admin-kelola-anggota.html");
        }, 800);
      } catch (err) {
        showToast(getFriendlyErrorMessage(err));
        deleteConfirm.disabled = false;
        deleteConfirm.textContent = defaultText;
      }
    });
  } catch (err) {
    showToast(getFriendlyErrorMessage(err));
  }
}

async function initAdminPages() {
  const isAdminPage =
    document.getElementById("adApplicantList") ||
    document.getElementById("akMemberList") ||
    document.querySelector(".page-admin-detail");

  if (!isAdminPage) return;
  if (!isSupabaseConfigured()) {
    showToast("Konfigurasi Supabase belum diisi di assets/js/supabase-config.js.");
    return;
  }

  const authCtx = await requireAdmin({ loginPath: "login.html", homePath: "../index.html" });
  if (!authCtx) return;

  bindLogoutTriggers("[data-admin-logout]", "../index.html");

  await initAdminDashboardPage();
  await initAdminKelolaAnggotaPage();
  await initAdminDetailBerkasPage();
  await initAdminDetailAnggotaPage();
}

document.addEventListener("DOMContentLoaded", initAdminPages);
