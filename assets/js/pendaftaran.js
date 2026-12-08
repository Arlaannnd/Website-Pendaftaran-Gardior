/**
 * Gardior FA — Backend Service & Page Binder: Formulir Pendaftaran 3 Halaman & Auto-Save Draft
 */
import {
  supabase,
  isSupabaseConfigured,
  STORAGE_BUCKET,
  ALLOWED_MIME_TYPES,
  validateUploadFile,
  getSignedBerkasUrl,
  requireAuth,
} from "./supabase-client.js";
import {
  showToast,
  formatFileSize,
  getFriendlyErrorMessage,
} from "./ui.js";

const PHOTO_MIME_TYPES = ["image/jpeg", "image/png"];
const DRAFT_STORAGE_KEY = "gardior_form_draft";
const ACTIVE_UID_KEY = "gardior_active_uid";

/**
 * Konversi tanggal input (dd/mm/yyyy atau yyyy-mm-dd) menjadi YYYY-MM-DD untuk PostgreSQL DATE.
 */
export function normalizeIsoDate(rawDate) {
  const val = String(rawDate || "").trim();
  let iso = "";

  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    iso = val;
  } else {
    const dmy = val.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmy) {
      iso = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    }
  }

  if (!iso) {
    throw new Error("Format tanggal lahir tidak valid. Gunakan dd/mm/yyyy atau yyyy-mm-dd.");
  }

  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new Error("Tanggal lahir tidak valid. Periksa kembali hari, bulan, dan tahun.");
  }

  return iso;
}

function formatDateDmy(isoDate) {
  if (!isoDate) return "";
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(isoDate);
}

function sanitizeFilename(originalName) {
  return String(originalName || "file")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/* ==========================================================================
 * HELPER DRAFT LOCALSTORAGE (PER AKUN)
 * ========================================================================== */

function getEffectiveUserId(authCtx) {
  const uid = authCtx?.user?.id || authCtx?.profile?.id;
  if (uid) {
    localStorage.setItem(ACTIVE_UID_KEY, uid);
    return uid;
  }
  return localStorage.getItem(ACTIVE_UID_KEY) || "guest";
}

function getDraftKey(userId) {
  return `${DRAFT_STORAGE_KEY}_${userId || localStorage.getItem(ACTIVE_UID_KEY) || "guest"}`;
}

function readDraft(userId) {
  try {
    return JSON.parse(localStorage.getItem(getDraftKey(userId)) || "{}");
  } catch {
    return {};
  }
}

function saveDraft(patch, userId) {
  const merged = { ...readDraft(userId), ...patch };
  localStorage.setItem(getDraftKey(userId), JSON.stringify(merged));
  return merged;
}

function clearDraft(userId) {
  localStorage.removeItem(getDraftKey(userId));
}

/* ==========================================================================
 * SUPABASE STORAGE & RPC SERVICES
 * ========================================================================== */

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

/* ==========================================================================
 * LANGKAH 1: formulir.html (Data Diri -> lanjut ke formulir-ortu.html)
 * ========================================================================== */

function setupStep1Page() {
  const form = document.getElementById("multiStepRegForm");
  if (!form) return null;

  const btnNextStep = document.getElementById("btnNextStep");
  const regStepError = document.getElementById("regStepError");

  const STEP1_FIELDS = {
    nama_lengkap: "fNama",
    jenis_kelamin: "fGender",
    posisi_bermain: "fPosisi",
    tempat_lahir: "fTempatLahir",
    tanggal_lahir: "fTanggalLahir",
    asal_sekolah: "fSekolah",
    alamat: "fAlamat",
  };

  let activeUserId = getEffectiveUserId(null);

  function showStepError(msg) {
    if (!regStepError) return;
    regStepError.textContent = msg;
    regStepError.classList.remove("hidden");
  }

  function collectStep1Data() {
    const data = {};
    for (const [key, elId] of Object.entries(STEP1_FIELDS)) {
      const el = document.getElementById(elId);
      if (el) data[key] = el.value.trim();
    }
    return data;
  }

  function persistStep1(extra = {}) {
    saveDraft({ ...collectStep1Data(), ...extra }, activeUserId);
  }

  function validateStep1() {
    regStepError?.classList.add("hidden");
    const step1Panel = document.querySelector('[data-step-panel="1"]') || form;
    const requiredInputs = step1Panel.querySelectorAll("[required]");

    for (const el of requiredInputs) {
      if (!el.value.trim()) {
        showStepError("Harap lengkapi seluruh kolom bertanda (*) sebelum melanjutkan.");
        el.focus();
        return false;
      }
    }

    try {
      normalizeIsoDate(document.getElementById("fTanggalLahir").value);
    } catch (err) {
      showStepError(err.message);
      document.getElementById("fTanggalLahir")?.focus();
      return false;
    }

    return true;
  }

  // Simpan otomatis setiap kali user mengetik atau memilih opsi
  form.addEventListener("input", () => persistStep1({ lastPage: "formulir.html" }));
  form.addEventListener("change", () => persistStep1({ lastPage: "formulir.html" }));

  // Tombol "Lanjut ke Orang Tua/Wali" -> validasi, simpan draft, pindah ke formulir-ortu.html
  btnNextStep?.addEventListener("click", (e) => {
    e.preventDefault();
    if (!validateStep1()) return;
    persistStep1({ lastPage: "formulir-ortu.html" });
    window.location.href = "formulir-ortu.html";
  });

  // Cegah submit langsung di halaman 1 (arahkan ke halaman 2)
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!validateStep1()) return;
    persistStep1({ lastPage: "formulir-ortu.html" });
    window.location.href = "formulir-ortu.html";
  });

  // Isi ulang dari localStorage segera saat halaman terbuka
  const initialDraft = readDraft(activeUserId);
  for (const [key, elId] of Object.entries(STEP1_FIELDS)) {
    const el = document.getElementById(elId);
    if (el && initialDraft[key]) el.value = initialDraft[key];
  }

  // Sinkronisasi setelah sesi auth & data Supabase dimuat
  return async function hydrateStep1(authCtx) {
    activeUserId = getEffectiveUserId(authCtx);
    const profile = authCtx?.profile || {};
    const draft = readDraft(activeUserId);

    try {
      const existing = await getMyRegistrationForForm();
      if (existing?.pendaftaran) {
        const reg = existing.pendaftaran;
        if (reg.status !== "DITOLAK") {
          clearDraft(activeUserId);
          showToast("Anda sudah mengirimkan formulir pendaftaran. Mengalihkan ke halaman status...");
          setTimeout(() => window.location.replace("status-pendaftaran.html"), 900);
          return;
        }

        // Mode perbaikan (DITOLAK): jangan auto-redirect ke halaman lain, izinkan edit dari Langkah 1
        document.getElementById("fNama").value = draft.nama_lengkap || reg.nama_lengkap || "";
        document.getElementById("fGender").value = draft.jenis_kelamin || reg.jenis_kelamin || "";
        document.getElementById("fPosisi").value = draft.posisi_bermain || reg.posisi_bermain || "";
        document.getElementById("fTempatLahir").value = draft.tempat_lahir || reg.tempat_lahir || "";
        document.getElementById("fTanggalLahir").value =
          draft.tanggal_lahir || formatDateDmy(reg.tanggal_lahir);
        document.getElementById("fSekolah").value = draft.asal_sekolah || reg.asal_sekolah || "";
        document.getElementById("fAlamat").value = draft.alamat || reg.alamat || "";
        persistStep1({ lastPage: "formulir.html" });
        return;
      }
    } catch (err) {
      showToast(getFriendlyErrorMessage(err));
    }

    // Jika pendaftaran baru & tab sempat tertutup di halaman 2 atau 3, lanjutkan ke halaman terakhir
    const isIntentionalBack =
      new URLSearchParams(window.location.search).get("edit") === "1" ||
      document.referrer.includes("formulir-ortu.html");

    if (
      !isIntentionalBack &&
      (draft.lastPage === "formulir-ortu.html" || draft.lastPage === "formulir-berkas.html")
    ) {
      window.location.replace(draft.lastPage);
      return;
    }

    // Pendaftaran baru di Langkah 1: pulihkan draft atau prefill nama dari profil
    let hasRestored = false;
    for (const [key, elId] of Object.entries(STEP1_FIELDS)) {
      const el = document.getElementById(elId);
      if (el && draft[key]) {
        el.value = draft[key];
        hasRestored = true;
      }
    }

    if (!document.getElementById("fNama").value && profile.nama_lengkap) {
      document.getElementById("fNama").value = profile.nama_lengkap;
    }

    if (hasRestored) {
      showToast("Melanjutkan pengisian formulir dari data terakhir Anda.");
    }
  };
}

/* ==========================================================================
 * LANGKAH 2: formulir-ortu.html (Data Wali -> lanjut ke formulir-berkas.html)
 * ========================================================================== */

/* ==========================================================================
 * LANGKAH 2: formulir-ortu.html (Data Wali -> lanjut ke formulir-berkas.html)
 * ========================================================================== */

function setupStep2OrtuPage() {
  const ortuForm = document.getElementById("ortuStandaloneForm");
  if (!ortuForm) return null;

  const ortuError = document.getElementById("ortuError");
  let activeUserId = getEffectiveUserId(null);

  function collectOrtuData() {
    return {
      nama_wali: document.getElementById("oWaliNama")?.value.trim() || "",
      hubungan_wali: document.getElementById("oWaliHubungan")?.value || "",
      kontak_wali: document.getElementById("oWaliWa")?.value.trim() || "",
      email_wali: document.getElementById("oWaliEmail")?.value.trim() || "",
    };
  }

  function persistOrtu(extra = {}) {
    saveDraft({ ...collectOrtuData(), ...extra }, activeUserId);
  }

  const initialDraft = readDraft(activeUserId);
  if (initialDraft.nama_wali) document.getElementById("oWaliNama").value = initialDraft.nama_wali;
  if (initialDraft.hubungan_wali) {
    document.getElementById("oWaliHubungan").value = initialDraft.hubungan_wali;
  }
  if (initialDraft.kontak_wali) document.getElementById("oWaliWa").value = initialDraft.kontak_wali;
  if (initialDraft.email_wali) document.getElementById("oWaliEmail").value = initialDraft.email_wali;

  ortuForm.addEventListener("input", () => persistOrtu({ lastPage: "formulir-ortu.html" }));
  ortuForm.addEventListener("change", () => persistOrtu({ lastPage: "formulir-ortu.html" }));

  document.querySelector('a[href="formulir.html"]')?.addEventListener("click", () => {
    persistOrtu({ lastPage: "formulir.html" });
  });

  ortuForm.addEventListener("submit", (e) => {
    e.preventDefault();
    ortuError?.classList.add("hidden");

    const data = collectOrtuData();
    if (!data.nama_wali || !data.hubungan_wali || !data.kontak_wali) {
      if (ortuError) {
        ortuError.textContent = "Harap lengkapi kolom bertanda (*) sebelum melanjutkan.";
        ortuError.classList.remove("hidden");
      }
      return;
    }

    persistOrtu({ lastPage: "formulir-berkas.html" });
    window.location.href = "formulir-berkas.html";
  });

  return async function hydrateStep2(authCtx) {
    activeUserId = getEffectiveUserId(authCtx);
    const draft = readDraft(activeUserId);

    try {
      const existing = await getMyRegistrationForForm();
      if (existing?.pendaftaran) {
        const reg = existing.pendaftaran;
        if (reg.status !== "DITOLAK") {
          clearDraft(activeUserId);
          window.location.replace("status-pendaftaran.html");
          return;
        }

        document.getElementById("oWaliNama").value = draft.nama_wali || reg.nama_wali || "";
        document.getElementById("oWaliHubungan").value =
          draft.hubungan_wali || reg.hubungan_wali || "";
        document.getElementById("oWaliWa").value = draft.kontak_wali || reg.kontak_wali || "";
        document.getElementById("oWaliEmail").value = draft.email_wali ?? (reg.email_wali || "");
        persistOrtu();
        return;
      }
    } catch (_) {}

    if (draft.nama_wali) document.getElementById("oWaliNama").value = draft.nama_wali;
    if (draft.hubungan_wali) document.getElementById("oWaliHubungan").value = draft.hubungan_wali;
    if (draft.kontak_wali) document.getElementById("oWaliWa").value = draft.kontak_wali;
    if (draft.email_wali) document.getElementById("oWaliEmail").value = draft.email_wali;
  };
}

/* ==========================================================================
 * LANGKAH 3: formulir-berkas.html (Upload Berkas & Kirim Pendaftaran)
 * ========================================================================== */

function setupStep3BerkasPage() {
  const berkasForm = document.getElementById("berkasStandaloneForm");
  if (!berkasForm) return null;

  const bPasFoto = document.getElementById("bPasFoto");
  const bDokumen = document.getElementById("bDokumen");
  const pasFotoDropzone = document.getElementById("pasFotoDropzone");
  const pasFotoPreviewCard = document.getElementById("pasFotoPreviewCard");
  const bPasFotoName = document.getElementById("bPasFotoName");
  const bPasFotoSize = document.getElementById("bPasFotoSize");
  const bPasFotoThumb = document.getElementById("bPasFotoThumb");
  const dokumenDropzone = document.getElementById("dokumenDropzone");
  const dokumenPreviewCard = document.getElementById("dokumenPreviewCard");
  const bSetuju = document.getElementById("bSetuju");
  const berkasError = document.getElementById("berkasError");
  const submitBtn = berkasForm.querySelector('[type="submit"]');

  let activeUserId = getEffectiveUserId(null);
  let activeProfile = {};
  let selectedPasFotoFile = null;
  let selectedDokumenFile = null;
  let existingReg = null;

  document.querySelector('a[href="formulir-ortu.html"]')?.addEventListener("click", () => {
    saveDraft({ lastPage: "formulir-ortu.html" }, activeUserId);
  });

  document.getElementById("btnBrowsePasFoto")?.addEventListener("click", () => bPasFoto?.click());
  document.getElementById("btnGantiPasFoto")?.addEventListener("click", () => bPasFoto?.click());
  document.getElementById("btnBrowseDokumen")?.addEventListener("click", () => bDokumen?.click());
  document.getElementById("btnGantiDokumen")?.addEventListener("click", () => bDokumen?.click());

  function applyBPasFotoFile(file) {
    if (!file) return;
    try {
      validateUploadFile(file, PHOTO_MIME_TYPES);
      selectedPasFotoFile = file;
      if (bPasFotoName) bPasFotoName.textContent = file.name;
      if (bPasFotoSize) bPasFotoSize.textContent = formatFileSize(file.size);
      if (bPasFotoThumb) bPasFotoThumb.src = URL.createObjectURL(file);
      pasFotoDropzone?.classList.add("hidden");
      pasFotoPreviewCard?.classList.remove("hidden");
      berkasError?.classList.add("hidden");
    } catch (err) {
      bPasFoto.value = "";
      if (berkasError) {
        berkasError.textContent = err.message;
        berkasError.classList.remove("hidden");
      }
    }
  }

  bPasFoto?.addEventListener("change", () => applyBPasFotoFile(bPasFoto.files[0]));
  if (pasFotoDropzone) {
    ["dragenter", "dragover"].forEach((ev) => {
      pasFotoDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        pasFotoDropzone.classList.add("is-dragover");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      pasFotoDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        pasFotoDropzone.classList.remove("is-dragover");
      });
    });
    pasFotoDropzone.addEventListener("drop", (e) => applyBPasFotoFile(e.dataTransfer.files[0]));
  }

  function applyBDokumenFile(file) {
    if (!file) return;
    try {
      validateUploadFile(file, ALLOWED_MIME_TYPES);
      selectedDokumenFile = file;
      document.getElementById("bDokumenName").textContent = file.name;
      document.getElementById("bDokumenSize").textContent = formatFileSize(file.size);
      dokumenDropzone?.classList.add("hidden");
      dokumenPreviewCard?.classList.remove("hidden");
      berkasError?.classList.add("hidden");
    } catch (err) {
      bDokumen.value = "";
      if (berkasError) {
        berkasError.textContent = err.message;
        berkasError.classList.remove("hidden");
      }
    }
  }

  bDokumen?.addEventListener("change", () => applyBDokumenFile(bDokumen.files[0]));
  if (dokumenDropzone) {
    ["dragenter", "dragover"].forEach((ev) => {
      dokumenDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dokumenDropzone.classList.add("is-dragover");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      dokumenDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dokumenDropzone.classList.remove("is-dragover");
      });
    });
    dokumenDropzone.addEventListener("drop", (e) => applyBDokumenFile(e.dataTransfer.files[0]));
  }

  berkasForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    berkasError?.classList.add("hidden");

    if (!bSetuju?.checked) {
      if (berkasError) {
        berkasError.textContent = "Harap centang persetujuan pernyataan keaslian berkas sebelum mengirim.";
        berkasError.classList.remove("hidden");
      }
      return;
    }

    const draft = readDraft(activeUserId);
    const prevReg = existingReg?.pendaftaran;

    if (prevReg && prevReg.status === "DITOLAK") {
      const defaultBtnText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Mengirim ulang...";
      try {
        await resubmitRegistration(
          {
            nama_lengkap: draft.nama_lengkap || prevReg.nama_lengkap,
            tempat_lahir: draft.tempat_lahir || prevReg.tempat_lahir,
            tanggal_lahir: draft.tanggal_lahir || prevReg.tanggal_lahir,
            jenis_kelamin: draft.jenis_kelamin || prevReg.jenis_kelamin,
            alamat: draft.alamat || prevReg.alamat,
            no_whatsapp: prevReg.no_whatsapp || activeProfile.no_whatsapp || draft.kontak_wali,
            email: prevReg.email || activeProfile.email || "",
            asal_sekolah: draft.asal_sekolah || prevReg.asal_sekolah,
            posisi_bermain: draft.posisi_bermain || prevReg.posisi_bermain,
            nama_wali: draft.nama_wali || prevReg.nama_wali,
            hubungan_wali: draft.hubungan_wali || prevReg.hubungan_wali,
            kontak_wali: draft.kontak_wali || prevReg.kontak_wali,
            email_wali: draft.email_wali ?? prevReg.email_wali,
          },
          { pasFotoFile: selectedPasFotoFile, dokumenFile: selectedDokumenFile }
        );
        clearDraft(activeUserId);
        showToast("Perbaikan berkas berhasil dikirim ulang!");
        setTimeout(() => window.location.replace("status-pendaftaran.html"), 1000);
      } catch (err) {
        if (berkasError) {
          berkasError.textContent = getFriendlyErrorMessage(err);
          berkasError.classList.remove("hidden");
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = defaultBtnText;
      }
      return;
    }

    if (!draft.nama_lengkap || !draft.tanggal_lahir) {
      showToast("Silakan lengkapi Data Diri pada Langkah 1 terlebih dahulu.");
      setTimeout(() => window.location.replace("formulir.html"), 900);
      return;
    }
    if (!draft.nama_wali || !draft.hubungan_wali || !draft.kontak_wali) {
      showToast("Silakan lengkapi Data Orang Tua/Wali pada Langkah 2 terlebih dahulu.");
      setTimeout(() => window.location.replace("formulir-ortu.html"), 900);
      return;
    }

    const defaultBtnText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "Mengunggah berkas & menyimpan...";
    try {
      await submitRegistration(
        {
          ...draft,
          no_whatsapp: activeProfile.no_whatsapp || draft.kontak_wali,
          email: activeProfile.email || "",
        },
        { pasFotoFile: selectedPasFotoFile, dokumenFile: selectedDokumenFile }
      );
      clearDraft(activeUserId);
      showToast("Pendaftaran berhasil dikirim!");
      setTimeout(() => window.location.replace("status-pendaftaran.html"), 1000);
    } catch (err) {
      if (berkasError) {
        berkasError.textContent = getFriendlyErrorMessage(err);
        berkasError.classList.remove("hidden");
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = defaultBtnText;
    }
  });

  return async function hydrateStep3(authCtx) {
    activeUserId = getEffectiveUserId(authCtx);
    activeProfile = authCtx?.profile || {};

    try {
      existingReg = await getMyRegistrationForForm();
      if (existingReg?.pendaftaran) {
        const reg = existingReg.pendaftaran;
        if (reg.status !== "DITOLAK") {
          clearDraft(activeUserId);
          window.location.replace("status-pendaftaran.html");
          return;
        }

        if (submitBtn) submitBtn.textContent = "Kirim Ulang Perbaikan";
        const fotoRow = existingReg.berkas.find((b) => b.jenis_berkas === "PAS_FOTO");
        const docRow = existingReg.berkas.find((b) => b.jenis_berkas === "DOKUMEN_IDENTITAS");
        if (fotoRow) {
          if (bPasFotoName) bPasFotoName.textContent = fotoRow.storage_path.split("/").pop();
          if (bPasFotoSize) bPasFotoSize.textContent = formatFileSize(fotoRow.ukuran_file);
          if (fotoRow.signedUrl && bPasFotoThumb) bPasFotoThumb.src = fotoRow.signedUrl;
          pasFotoDropzone?.classList.add("hidden");
          pasFotoPreviewCard?.classList.remove("hidden");
        }
        if (docRow) {
          document.getElementById("bDokumenName").textContent = docRow.storage_path.split("/").pop();
          document.getElementById("bDokumenSize").textContent = formatFileSize(docRow.ukuran_file);
          dokumenDropzone?.classList.add("hidden");
          dokumenPreviewCard?.classList.remove("hidden");
        }
      }
    } catch (_) {}
  };
}

/* ==========================================================================
 * INISIALISASI HALAMAN
 * ========================================================================== */

async function initFormPages() {
  const hydrate1 = setupStep1Page();
  const hydrate2 = setupStep2OrtuPage();
  const hydrate3 = setupStep3BerkasPage();

  if (!hydrate1 && !hydrate2 && !hydrate3) return;

  if (!isSupabaseConfigured()) {
    showToast("Konfigurasi Supabase belum diisi di assets/js/supabase-config.js.");
    return;
  }

  const authCtx = await requireAuth("login.html");
  if (!authCtx) return;

  if (hydrate1) await hydrate1(authCtx);
  if (hydrate2) await hydrate2(authCtx);
  if (hydrate3) await hydrate3(authCtx);
}

document.addEventListener("DOMContentLoaded", initFormPages);