/**
 * Gardior FA — Backend Service & Page Binder: Beranda Publik & Inline Edit Admin (konten_akademi)
 */
import {
  supabase,
  isSupabaseConfigured,
  getSession,
  getCurrentProfile,
  requireAdmin,
} from "./supabase-client.js";
import {
  showToast,
  escapeHtml,
  formatRupiah,
  getFriendlyErrorMessage,
} from "./ui.js";
import { bindLogoutTriggers } from "./auth.js";

export const KATEGORI_KONTEN = [
  "HERO",
  "JADWAL_LOKASI",
  "SYARAT",
  "BIAYA_MASUK",
  "KONTAK_WA",
];

/**
 * Ambil seluruh konten beranda akademi yang dapat dibaca publik.
 */
export async function fetchKontenAkademi() {
  const { data, error } = await supabase
    .from("konten_akademi")
    .select("id, kategori, judul, isi, updated_at")
    .order("kategori", { ascending: true });

  if (error) throw error;

  const byCategory = {};
  for (const row of data || []) {
    byCategory[row.kategori] = row;
  }
  return byCategory;
}

/**
 * Perbarui atau simpan konten akademi per kategori (khusus role admin).
 */
export async function upsertKontenAkademi(kategori, judul, isi) {
  if (!KATEGORI_KONTEN.includes(kategori)) {
    throw new Error(`Kategori konten tidak valid: ${kategori}`);
  }

  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") {
    throw new Error("Hanya admin yang berhak mengubah konten beranda.");
  }

  const { data, error } = await supabase
    .from("konten_akademi")
    .upsert(
      {
        kategori,
        judul: String(judul || "").trim(),
        isi: isi ?? {},
      },
      { onConflict: "kategori" }
    )
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Terapkan konten dari Supabase ke DOM beranda (index.html, dashboard.html, admin-beranda.html).
 */
export function applyKontenToDom(konten) {
  if (!konten) return;

  // HERO
  if (konten.HERO) {
    const heroTitle =
      document.getElementById("adminHeroTitle") || document.querySelector(".hero-title");
    const heroDesc =
      document.getElementById("adminHeroDesc") || document.querySelector(".hero-description");

    if (heroTitle && konten.HERO.judul) {
      heroTitle.innerHTML = escapeHtml(konten.HERO.judul).replace(/\n/g, "<br />");
    }
    if (heroDesc && konten.HERO.isi?.deskripsi) {
      heroDesc.textContent = konten.HERO.isi.deskripsi;
    }

    const statValues = document.querySelectorAll(".hero-stats .stat-value");
    if (statValues[0] && konten.HERO.isi?.stat_berdiri) {
      statValues[0].textContent = konten.HERO.isi.stat_berdiri;
    }
    if (statValues[1] && konten.HERO.isi?.stat_online) {
      statValues[1].textContent = konten.HERO.isi.stat_online;
    }
  }

  // JADWAL_LOKASI
  if (konten.JADWAL_LOKASI) {
    const lokasiEl =
      document.getElementById("adminLokasiText") ||
      document.querySelector(".card-schedule .card-sub");
    if (lokasiEl && konten.JADWAL_LOKASI.isi?.lokasi) {
      lokasiEl.textContent = konten.JADWAL_LOKASI.isi.lokasi;
    }

    const jadwalArr = konten.JADWAL_LOKASI.isi?.jadwal;
    if (Array.isArray(jadwalArr) && jadwalArr.length) {
      const adminMap = {
        "U-9": document.getElementById("adminJadwalU9"),
        "U-11": document.getElementById("adminJadwalU11"),
        "U-13": document.getElementById("adminJadwalU13"),
        "U-17": document.getElementById("adminJadwalU16"),
        "U-16": document.getElementById("adminJadwalU16"),
      };
      const rows = document.querySelectorAll(".schedule-list .schedule-row");

      jadwalArr.forEach((item, idx) => {
        if (adminMap[item.kelompok]) {
          adminMap[item.kelompok].textContent = item.waktu;
        } else if (rows[idx]) {
          const badge = rows[idx].querySelector(".age-badge");
          const time = rows[idx].querySelector(".schedule-time");
          if (badge) badge.textContent = item.kelompok;
          if (time) time.textContent = item.waktu;
        }
      });
    }
  }

  // SYARAT
  if (konten.SYARAT) {
    const kelompokEl =
      document.getElementById("adminKelompokText") ||
      document.querySelectorAll(".mini-cards-row .mini-card-text")[0];
    const syaratEl =
      document.getElementById("adminSyaratText") ||
      document.querySelectorAll(".mini-cards-row .mini-card-text")[1];

    if (kelompokEl && konten.SYARAT.isi?.kelompok_usia) {
      kelompokEl.textContent = konten.SYARAT.isi.kelompok_usia;
    }
    if (syaratEl && konten.SYARAT.isi?.syarat_ringkas) {
      syaratEl.textContent = konten.SYARAT.isi.syarat_ringkas;
    }
  }

  // BIAYA_MASUK
  if (konten.BIAYA_MASUK) {
    const musimEl =
      document.getElementById("adminMusimText") ||
      document.querySelector(".card-fees .card-sub");
    if (musimEl && konten.BIAYA_MASUK.isi?.musim) {
      musimEl.textContent = konten.BIAYA_MASUK.isi.musim;
    }

    const rincian = konten.BIAYA_MASUK.isi?.rincian;
    if (Array.isArray(rincian) && rincian.length) {
      const feeIds = ["adminFeeDaftar", "adminFeeSpp", "adminFeeHtm", "adminFeeJersey"];
      const feeRows = document.querySelectorAll(".fee-list .fee-row");

      rincian.forEach((item, idx) => {
        const displayPrice =
          typeof item.nominal === "number" ? formatRupiah(item.nominal) : item.nominal;
        const targetById = feeIds[idx] ? document.getElementById(feeIds[idx]) : null;
        if (targetById) {
          targetById.textContent = displayPrice;
        } else if (feeRows[idx]) {
          const nameEl = feeRows[idx].querySelector(".fee-name");
          const noteEl = feeRows[idx].querySelector(".fee-note");
          const priceEl = feeRows[idx].querySelector(".fee-price");
          const unitEl = feeRows[idx].querySelector(".fee-unit");
          if (nameEl && item.nama) nameEl.textContent = item.nama;
          if (noteEl && item.catatan) noteEl.textContent = item.catatan;
          if (priceEl && displayPrice) priceEl.textContent = displayPrice;
          if (unitEl && item.satuan !== undefined) unitEl.textContent = item.satuan;
        }
      });
    }
  }
}

async function initPublicLandingPage() {
  const isAdminHome = document.body.classList.contains("page-admin-home");
  const isMemberHome = document.body.classList.contains("page-member");
  const isLanding = Boolean(document.querySelector(".hero-card")) && !isAdminHome && !isMemberHome;

  if (!isLanding && !isAdminHome && !isMemberHome) return;
  if (!isSupabaseConfigured()) return;

  let cachedKonten = {};
  try {
    cachedKonten = await fetchKontenAkademi();
    applyKontenToDom(cachedKonten);
  } catch (err) {
    console.warn("Gagal memuat konten akademi dari Supabase:", err);
  }

  // Sesuaikan navbar di index.html jika pengguna sudah login
  if (isLanding) {
    try {
      const session = await getSession();
      if (session) {
        const profile = await getCurrentProfile();
        const guestNav = document.getElementById("guestNavActions");
        const memberNav = document.getElementById("memberNavActions");
        const htmlPrefix = window.location.pathname.includes("/html/") ? "" : "html/";
        if (profile?.role === "admin" && guestNav) {
          guestNav.innerHTML = `<a href="${htmlPrefix}admin-beranda.html" class="btn btn-primary btn-admin-pill">Beranda Admin</a> <a href="${htmlPrefix}admin-dashboard.html" class="btn btn-outline">Dasbor Admin</a>`;
        } else if (guestNav && memberNav) {
          guestNav.classList.add("hidden");
          memberNav.classList.remove("hidden");
          document.getElementById("btnProfile")?.addEventListener("click", () => {
            window.location.href = `${htmlPrefix}profil.html`;
          });
          document.getElementById("btnNotifications")?.addEventListener("click", () => {
            window.location.href = `${htmlPrefix}notifikasi.html`;
          });
          document.getElementById("btnFormulir")?.addEventListener("click", () => {
            window.location.href = `${htmlPrefix}formulir.html`;
          });
        }
      }
    } catch (_) {}
  }

  // Mode Inline Edit Admin pada admin-beranda.html
  if (isAdminHome) {
    const authCtx = await requireAdmin({ loginPath: "login.html", homePath: "../index.html" });
    if (!authCtx) return;
    bindLogoutTriggers("[data-admin-logout]", "../index.html");

    const modal = document.getElementById("adminEditModal");
    const modalTitle = document.getElementById("adminEditModalTitle");
    const modalSub = document.getElementById("adminEditModalSub");
    const fieldsWrap = document.getElementById("adminEditFields");
    const editForm = document.getElementById("adminEditForm");
    const closeBtn = document.getElementById("adminEditModalClose");
    const cancelBtn = document.getElementById("adminEditCancel");

    if (!modal || !editForm) return;
    let activeSection = null;

    function openEditModal(section) {
      activeSection = section;
      fieldsWrap.innerHTML = "";

      if (section === "hero") {
        modalTitle.textContent = "Edit Hero Beranda";
        modalSub.textContent = "Perbarui judul utama dan deskripsi pengantar.";
        const currentTitle = document
          .getElementById("adminHeroTitle")
          .innerHTML.replace(/<br\s*\/?>/gi, "\n")
          .trim();
        const currentDesc = document.getElementById("adminHeroDesc").textContent.trim();

        fieldsWrap.innerHTML = `
          <div class="form-group">
            <label for="editHeroTitle">Judul Hero (pisahkan baris dengan Enter)</label>
            <textarea id="editHeroTitle" required>${escapeHtml(currentTitle)}</textarea>
          </div>
          <div class="form-group">
            <label for="editHeroDesc">Deskripsi Hero</label>
            <textarea id="editHeroDesc" required>${escapeHtml(currentDesc)}</textarea>
          </div>
        `;
      } else if (section === "info") {
        modalTitle.textContent = "Edit Informasi Akademi";
        modalSub.textContent = "Perbarui lokasi, jadwal latihan, kelompok usia, dan syarat.";
        fieldsWrap.innerHTML = `
          <div class="form-group">
            <label for="editLokasi">Lokasi Latihan</label>
            <input id="editLokasi" type="text" value="${escapeHtml(document.getElementById("adminLokasiText").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editU9">Jadwal U-9</label>
            <input id="editU9" type="text" value="${escapeHtml(document.getElementById("adminJadwalU9").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editU11">Jadwal U-11</label>
            <input id="editU11" type="text" value="${escapeHtml(document.getElementById("adminJadwalU11").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editU13">Jadwal U-13</label>
            <input id="editU13" type="text" value="${escapeHtml(document.getElementById("adminJadwalU13").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editU16">Jadwal U-17</label>
            <input id="editU16" type="text" value="${escapeHtml(document.getElementById("adminJadwalU16").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editKelompok">Ringkasan Kelompok Usia</label>
            <input id="editKelompok" type="text" value="${escapeHtml(document.getElementById("adminKelompokText").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editSyarat">Ringkasan Syarat</label>
            <input id="editSyarat" type="text" value="${escapeHtml(document.getElementById("adminSyaratText").textContent.trim())}" required />
          </div>
        `;
      } else if (section === "fee") {
        modalTitle.textContent = "Edit Biaya Pendaftaran";
        modalSub.textContent = "Perbarui musim ajaran dan nominal rincian biaya.";
        fieldsWrap.innerHTML = `
          <div class="form-group">
            <label for="editMusim">Musim Ajaran</label>
            <input id="editMusim" type="text" value="${escapeHtml(document.getElementById("adminMusimText").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editFeeDaftar">Biaya Pendaftaran (Rp)</label>
            <input id="editFeeDaftar" type="text" value="${escapeHtml(document.getElementById("adminFeeDaftar").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editFeeSpp">SPP Bulanan (Rp)</label>
            <input id="editFeeSpp" type="text" value="${escapeHtml(document.getElementById("adminFeeSpp").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editFeeHtm">HTM Lapangan (Rp)</label>
            <input id="editFeeHtm" type="text" value="${escapeHtml(document.getElementById("adminFeeHtm").textContent.trim())}" required />
          </div>
          <div class="form-group">
            <label for="editFeeJersey">Jersey Latihan/Tanding (Rp)</label>
            <input id="editFeeJersey" type="text" value="${escapeHtml(document.getElementById("adminFeeJersey").textContent.trim())}" required />
          </div>
        `;
      }

      modal.classList.remove("hidden");
    }

    function closeEditModal() {
      modal.classList.add("hidden");
    }

    document.querySelectorAll("[data-edit-section]").forEach((btn) => {
      btn.addEventListener("click", () => openEditModal(btn.dataset.editSection));
    });

    closeBtn?.addEventListener("click", closeEditModal);
    cancelBtn?.addEventListener("click", closeEditModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeEditModal();
    });

    const parseNominal = (raw) => {
      const digits = String(raw || "").replace(/[^0-9]/g, "");
      return digits ? Number(digits) : raw;
    };

    editForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = editForm.querySelector('[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        if (activeSection === "hero") {
          const heroTitle = document.getElementById("editHeroTitle").value.trim();
          const heroDesc = document.getElementById("editHeroDesc").value.trim();
          const prevIsi = cachedKonten.HERO?.isi || {};
          const updated = await upsertKontenAkademi("HERO", heroTitle, {
            ...prevIsi,
            deskripsi: heroDesc,
          });
          cachedKonten.HERO = updated;
        } else if (activeSection === "info") {
          const lokasi = document.getElementById("editLokasi").value.trim();
          const u9 = document.getElementById("editU9").value.trim();
          const u11 = document.getElementById("editU11").value.trim();
          const u13 = document.getElementById("editU13").value.trim();
          const u17 = document.getElementById("editU16").value.trim();
          const kelompokUsia = document.getElementById("editKelompok").value.trim();
          const syaratRingkas = document.getElementById("editSyarat").value.trim();

          const [updatedJadwal, updatedSyarat] = await Promise.all([
            upsertKontenAkademi("JADWAL_LOKASI", "Jadwal & Lokasi Latihan", {
              lokasi,
              jadwal: [
                { kelompok: "U-9", waktu: u9 },
                { kelompok: "U-11", waktu: u11 },
                { kelompok: "U-13", waktu: u13 },
                { kelompok: "U-17", waktu: u17 },
              ],
            }),
            upsertKontenAkademi("SYARAT", "Kelompok Usia & Syarat Pendaftaran", {
              ...(cachedKonten.SYARAT?.isi || {}),
              kelompok_usia: kelompokUsia,
              syarat_ringkas: syaratRingkas,
            }),
          ]);

          cachedKonten.JADWAL_LOKASI = updatedJadwal;
          cachedKonten.SYARAT = updatedSyarat;
        } else if (activeSection === "fee") {
          const musim = document.getElementById("editMusim").value.trim();
          const updatedFee = await upsertKontenAkademi("BIAYA_MASUK", "Rincian Biaya Masuk", {
            musim,
            rincian: [
              {
                nama: "Pendaftaran",
                catatan: "Sekali diawal pendaftaran",
                nominal: parseNominal(document.getElementById("editFeeDaftar").value),
                satuan: "",
              },
              {
                nama: "SPP Bulanan",
                catatan: "Bimbingan pelatih berlisensi",
                nominal: parseNominal(document.getElementById("editFeeSpp").value),
                satuan: "/ bulan",
              },
              {
                nama: "HTM Lapangan",
                catatan: "Fasilitas GOR",
                nominal: parseNominal(document.getElementById("editFeeHtm").value),
                satuan: "/ sesi",
              },
              {
                nama: "Jersey Latihan/Tanding",
                catatan: "1 Set Official Gardior + Nama",
                nominal: parseNominal(document.getElementById("editFeeJersey").value),
                satuan: "/ jersey",
              },
            ],
          });
          cachedKonten.BIAYA_MASUK = updatedFee;
        }

        applyKontenToDom(cachedKonten);
        closeEditModal();
        showToast("Perubahan beranda berhasil disimpan ke database!");
      } catch (err) {
        showToast(getFriendlyErrorMessage(err));
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", initPublicLandingPage);
