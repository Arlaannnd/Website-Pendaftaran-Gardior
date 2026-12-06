/**
 * Gardior FA — Backend Service & Page Binder: Formulir Pendaftaran 3 Langkah & Upload Storage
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
 * Ambil data pendaftaran aktif milik user (via v_pendaftaran_peserta) beserta berkas & signed URL.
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

/* ==========================================================================
 * PAGE BINDERS: formulir.html, formulir-ortu.html, formulir-berkas.html
 * ========================================================================== */

function readDraft() {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveDraft(patch) {
  const merged = { ...readDraft(), ...patch };
  sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(merged));
  return merged;
}

async function initMultiStepForm(authCtx) {
  const form = document.getElementById("multiStepRegForm");
  if (!form) return;

  const profile = authCtx?.profile || {};
  const stepPanels = document.querySelectorAll("[data-step-panel]");
  const stepIndicators = document.querySelectorAll("[data-step-indicator]");
  const stepLines = document.querySelectorAll("[data-step-line]");
  const regStepLabel = document.getElementById("regStepLabel");
  const regStepPill = document.getElementById("regStepPill");
  const btnPrevStep = document.getElementById("btnPrevStep");
  const btnNextStep = document.getElementById("btnNextStep");
  const btnSubmitReg = document.getElementById("btnSubmitReg");
  const regStepError = document.getElementById("regStepError");

  const fPasFoto = document.getElementById("fPasFoto");
  const fDokumen = document.getElementById("fDokumen");
  const fPasFotoName = document.getElementById("fPasFotoName");
  const fPasFotoSize = document.getElementById("fPasFotoSize");
  const fPasFotoThumb = document.getElementById("fPasFotoThumb");
  const fDokumenDropzone = document.getElementById("fDokumenDropzone");
  const fDokumenPreviewCard = document.getElementById("fDokumenPreviewCard");
  const fDokumenName = document.getElementById("fDokumenName");
  const fDokumenSize = document.getElementById("fDokumenSize");

  const STEP_META = {
    1: { label: "LANGKAH 1 : DATA DIRI", nextText: "Lanjut ke Orang Tua/Wali" },
    2: { label: "LANGKAH 2 : DATA ORANG TUA/WALI", nextText: "Lanjut ke Berkas" },
    3: { label: "LANGKAH 3 : VERIFIKASI BERKAS", nextText: "" },
  };

  let currentStep = 1;
  let isResubmitMode = false;
  let selectedPasFotoFile = null;
  let selectedDokumenFile = null;
  let hasExistingPasFoto = false;
  let hasExistingDokumen = false;

  // Cek apakah akun sudah punya pendaftaran di Supabase
  try {
    const existing = await getMyRegistrationForForm();
    if (existing?.pendaftaran) {
      const reg = existing.pendaftaran;
      if (reg.status !== "DITOLAK") {
        showToast("Anda sudah mengirimkan formulir pendaftaran. Mengalihkan ke halaman status...");
        setTimeout(() => window.location.replace("status-pendaftaran.html"), 900);
        return;
      }

      // Status DITOLAK: aktifkan mode perbaikan & kirim ulang
      isResubmitMode = true;
      btnSubmitReg.textContent = "Kirim Ulang Perbaikan";
      document.getElementById("fNama").value = reg.nama_lengkap || "";
      document.getElementById("fGender").value = reg.jenis_kelamin || "";
      document.getElementById("fPosisi").value = reg.posisi_bermain || "";
      document.getElementById("fTempatLahir").value = reg.tempat_lahir || "";
      document.getElementById("fTanggalLahir").value = formatDateDmy(reg.tanggal_lahir);
      document.getElementById("fSekolah").value = reg.asal_sekolah || "";
      document.getElementById("fAlamat").value = reg.alamat || "";
      document.getElementById("fWaliNama").value = reg.nama_wali || "";
      document.getElementById("fWaliHubungan").value = reg.hubungan_wali || "Ayah Kandung";
      document.getElementById("fWaliWa").value = reg.kontak_wali || "";
      if (document.getElementById("fWaliEmail")) {
        document.getElementById("fWaliEmail").value = reg.email_wali || "";
      }

      const fotoRow = existing.berkas.find((b) => b.jenis_berkas === "PAS_FOTO");
      const docRow = existing.berkas.find((b) => b.jenis_berkas === "DOKUMEN_IDENTITAS");

      if (fotoRow) {
        hasExistingPasFoto = true;
        fPasFotoName.textContent = fotoRow.storage_path.split("/").pop();
        fPasFotoSize.textContent = formatFileSize(fotoRow.ukuran_file);
        if (fotoRow.signedUrl && fPasFotoThumb) fPasFotoThumb.src = fotoRow.signedUrl;
      }
      if (docRow) {
        hasExistingDokumen = true;
        fDokumenName.textContent = docRow.storage_path.split("/").pop();
        fDokumenSize.textContent = formatFileSize(docRow.ukuran_file);
        fDokumenDropzone?.classList.add("hidden");
        fDokumenPreviewCard?.classList.remove("hidden");
      }
    } else {
      // Pendaftaran baru: prefill dari profil akun
      if (profile.nama_lengkap) document.getElementById("fNama").value = profile.nama_lengkap;
      if (profile.no_whatsapp) document.getElementById("fWaliWa").value = profile.no_whatsapp;
      fPasFotoName.textContent = "Belum ada pas foto dipilih";
      fPasFotoSize.textContent = "Maks. 2 MB (JPG/PNG)";
    }
  } catch (err) {
    showToast(getFriendlyErrorMessage(err));
  }

  function renderStep(step) {
    currentStep = step;
    regStepError.classList.add("hidden");

    stepPanels.forEach((panel) => {
      panel.classList.toggle("hidden", Number(panel.dataset.stepPanel) !== step);
    });
    stepIndicators.forEach((ind) => {
      const idx = Number(ind.dataset.stepIndicator);
      const circle = ind.querySelector(".stepper-circle");
      ind.classList.toggle("is-active", idx === step);
      ind.classList.toggle("is-done", idx < step);
      circle.textContent = idx < step ? "✓" : String(idx);
    });
    stepLines.forEach((line) => {
      const idx = Number(line.dataset.stepLine);
      line.classList.toggle("is-done", idx < step);
    });

    regStepLabel.textContent = STEP_META[step].label;
    regStepPill.textContent = `${step}/3`;
    btnPrevStep.classList.toggle("hidden", step === 1);
    btnNextStep.classList.toggle("hidden", step === 3);
    btnSubmitReg.classList.toggle("hidden", step !== 3);
    if (STEP_META[step].nextText) btnNextStep.textContent = STEP_META[step].nextText;
  }

  function showStepError(msg) {
    regStepError.textContent = msg;
    regStepError.classList.remove("hidden");
  }

  function validateStep(step) {
    regStepError.classList.add("hidden");
    const activePanel = document.querySelector(`[data-step-panel="${step}"]`);
    const requiredInputs = activePanel.querySelectorAll("[required]");

    for (const el of requiredInputs) {
      if (el.type === "checkbox" && !el.checked) {
        showStepError("Harap centang persetujuan pernyataan data sebelum mengirim.");
        return false;
      }
      if (el.type !== "checkbox" && el.type !== "file" && !el.value.trim()) {
        showStepError("Harap lengkapi seluruh kolom bertanda (*) sebelum melanjutkan.");
        el.focus();
        return false;
      }
    }

    if (step === 1) {
      try {
        normalizeIsoDate(document.getElementById("fTanggalLahir").value);
      } catch (err) {
        showStepError(err.message);
        document.getElementById("fTanggalLahir").focus();
        return false;
      }
    }

    if (step === 3) {
      if (!selectedPasFotoFile && !hasExistingPasFoto) {
        showStepError("Harap pilih file Pas Foto calon siswa (JPG/PNG, maks. 2 MB).");
        return false;
      }
      if (!selectedDokumenFile && !hasExistingDokumen) {
        showStepError("Harap unggah Dokumen Identitas (KIA/Kartu Pelajar/Akta, maks. 2 MB).");
        return false;
      }
    }

    return true;
  }

  btnNextStep.addEventListener("click", () => {
    if (!validateStep(currentStep)) return;
    if (currentStep < 3) {
      renderStep(currentStep + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  btnPrevStep.addEventListener("click", () => {
    if (currentStep > 1) {
      renderStep(currentStep - 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  document.getElementById("btnGantiFPasFoto")?.addEventListener("click", () => fPasFoto.click());
  document.getElementById("btnBrowseFDokumen")?.addEventListener("click", () => fDokumen.click());
  document.getElementById("btnGantiFDokumen")?.addEventListener("click", () => fDokumen.click());

  fPasFoto.addEventListener("change", () => {
    const file = fPasFoto.files[0];
    if (!file) return;
    try {
      validateUploadFile(file, PHOTO_MIME_TYPES);
      selectedPasFotoFile = file;
      fPasFotoName.textContent = file.name;
      fPasFotoSize.textContent = formatFileSize(file.size);
      if (fPasFotoThumb) fPasFotoThumb.src = URL.createObjectURL(file);
      regStepError.classList.add("hidden");
    } catch (err) {
      fPasFoto.value = "";
      showStepError(err.message);
    }
  });

  function applyFDokumenFile(file) {
    if (!file) return;
    try {
      validateUploadFile(file, ALLOWED_MIME_TYPES);
      selectedDokumenFile = file;
      fDokumenName.textContent = file.name;
      fDokumenSize.textContent = formatFileSize(file.size);
      fDokumenDropzone?.classList.add("hidden");
      fDokumenPreviewCard?.classList.remove("hidden");
      regStepError.classList.add("hidden");
    } catch (err) {
      fDokumen.value = "";
      showStepError(err.message);
    }
  }

  fDokumen.addEventListener("change", () => applyFDokumenFile(fDokumen.files[0]));

  if (fDokumenDropzone) {
    ["dragenter", "dragover"].forEach((ev) => {
      fDokumenDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        fDokumenDropzone.classList.add("is-dragover");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      fDokumenDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        fDokumenDropzone.classList.remove("is-dragover");
      });
    });
    fDokumenDropzone.addEventListener("drop", (e) => {
      applyFDokumenFile(e.dataTransfer.files[0]);
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validateStep(3)) return;

    const defaultText = btnSubmitReg.textContent;
    btnSubmitReg.disabled = true;
    btnSubmitReg.textContent = "Mengunggah berkas & menyimpan...";

    try {
      const payload = {
        nama_lengkap: document.getElementById("fNama").value.trim(),
        jenis_kelamin: document.getElementById("fGender").value,
        posisi_bermain: document.getElementById("fPosisi").value,
        tempat_lahir: document.getElementById("fTempatLahir").value.trim(),
        tanggal_lahir: document.getElementById("fTanggalLahir").value.trim(),
        asal_sekolah: document.getElementById("fSekolah").value.trim(),
        alamat: document.getElementById("fAlamat").value.trim(),
        no_whatsapp: profile.no_whatsapp || document.getElementById("fWaliWa").value.trim(),
        email: profile.email || "",
        nama_wali: document.getElementById("fWaliNama").value.trim(),
        hubungan_wali: document.getElementById("fWaliHubungan").value,
        kontak_wali: document.getElementById("fWaliWa").value.trim(),
        email_wali: document.getElementById("fWaliEmail")?.value.trim() || "",
      };

      const files = {
        pasFotoFile: selectedPasFotoFile,
        dokumenFile: selectedDokumenFile,
      };

      if (isResubmitMode) {
        await resubmitRegistration(payload, files);
        showToast("Perbaikan formulir berhasil dikirim! Menunggu verifikasi ulang.");
      } else {
        await submitRegistration(payload, files);
        showToast("Pendaftaran berhasil dikirim! Mengalihkan ke status pendaftaran...");
      }

      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      setTimeout(() => {
        window.location.replace("status-pendaftaran.html");
      }, 1000);
    } catch (err) {
      showStepError(getFriendlyErrorMessage(err));
    } finally {
      btnSubmitReg.disabled = false;
      btnSubmitReg.textContent = defaultText;
    }
  });

  const params = new URLSearchParams(window.location.search);
  const initialStep = Number(params.get("step"));
  if (initialStep >= 1 && initialStep <= 3) {
    renderStep(initialStep);
  }
}

async function initStandaloneOrtuForm() {
  const ortuForm = document.getElementById("ortuStandaloneForm");
  if (!ortuForm) return;

  const ortuError = document.getElementById("ortuError");
  const draft = readDraft();
  if (draft.nama_wali) document.getElementById("oWaliNama").value = draft.nama_wali;
  if (draft.hubungan_wali) document.getElementById("oWaliHubungan").value = draft.hubungan_wali;
  if (draft.kontak_wali) document.getElementById("oWaliWa").value = draft.kontak_wali;
  if (draft.email_wali) document.getElementById("oWaliEmail").value = draft.email_wali;

  ortuForm.addEventListener("submit", (e) => {
    e.preventDefault();
    ortuError?.classList.add("hidden");

    const namaWali = document.getElementById("oWaliNama").value.trim();
    const hubunganWali = document.getElementById("oWaliHubungan").value;
    const kontakWali = document.getElementById("oWaliWa").value.trim();
    const emailWali = document.getElementById("oWaliEmail").value.trim();

    if (!namaWali || !kontakWali) {
      if (ortuError) {
        ortuError.textContent = "Harap lengkapi kolom bertanda (*) sebelum melanjutkan.";
        ortuError.classList.remove("hidden");
      }
      return;
    }

    saveDraft({
      nama_wali: namaWali,
      hubungan_wali: hubunganWali,
      kontak_wali: kontakWali,
      email_wali: emailWali,
    });
    window.location.href = "formulir-berkas.html";
  });
}

async function initStandaloneBerkasForm(authCtx) {
  const berkasForm = document.getElementById("berkasStandaloneForm");
  if (!berkasForm) return;

  const bPasFoto = document.getElementById("bPasFoto");
  const bDokumen = document.getElementById("bDokumen");
  const dokumenDropzone = document.getElementById("dokumenDropzone");
  const dokumenPreviewCard = document.getElementById("dokumenPreviewCard");
  const bSetuju = document.getElementById("bSetuju");
  const berkasError = document.getElementById("berkasError");
  const submitBtn = berkasForm.querySelector('[type="submit"]');

  let selectedPasFotoFile = null;
  let selectedDokumenFile = null;
  let existingReg = null;

  try {
    existingReg = await getMyRegistrationForForm();
    if (existingReg?.pendaftaran) {
      const fotoRow = existingReg.berkas.find((b) => b.jenis_berkas === "PAS_FOTO");
      const docRow = existingReg.berkas.find((b) => b.jenis_berkas === "DOKUMEN_IDENTITAS");
      if (fotoRow) {
        document.getElementById("bPasFotoName").textContent = fotoRow.storage_path.split("/").pop();
        document.getElementById("bPasFotoSize").textContent = formatFileSize(fotoRow.ukuran_file);
        if (fotoRow.signedUrl) document.getElementById("bPasFotoThumb").src = fotoRow.signedUrl;
      }
      if (docRow) {
        document.getElementById("bDokumenName").textContent = docRow.storage_path.split("/").pop();
        document.getElementById("bDokumenSize").textContent = formatFileSize(docRow.ukuran_file);
        dokumenDropzone.classList.add("hidden");
        dokumenPreviewCard.classList.remove("hidden");
      }
    }
  } catch (_) {}

  document.getElementById("btnGantiPasFoto")?.addEventListener("click", () => bPasFoto.click());
  document.getElementById("btnBrowseDokumen")?.addEventListener("click", () => bDokumen.click());
  document.getElementById("btnGantiDokumen")?.addEventListener("click", () => bDokumen.click());

  bPasFoto.addEventListener("change", () => {
    const file = bPasFoto.files[0];
    if (!file) return;
    try {
      validateUploadFile(file, PHOTO_MIME_TYPES);
      selectedPasFotoFile = file;
      document.getElementById("bPasFotoName").textContent = file.name;
      document.getElementById("bPasFotoSize").textContent = formatFileSize(file.size);
      document.getElementById("bPasFotoThumb").src = URL.createObjectURL(file);
      berkasError.classList.add("hidden");
    } catch (err) {
      bPasFoto.value = "";
      berkasError.textContent = err.message;
      berkasError.classList.remove("hidden");
    }
  });

  function applyBDokumenFile(file) {
    if (!file) return;
    try {
      validateUploadFile(file, ALLOWED_MIME_TYPES);
      selectedDokumenFile = file;
      document.getElementById("bDokumenName").textContent = file.name;
      document.getElementById("bDokumenSize").textContent = formatFileSize(file.size);
      dokumenDropzone.classList.add("hidden");
      dokumenPreviewCard.classList.remove("hidden");
      berkasError.classList.add("hidden");
    } catch (err) {
      bDokumen.value = "";
      berkasError.textContent = err.message;
      berkasError.classList.remove("hidden");
    }
  }

  bDokumen.addEventListener("change", () => applyBDokumenFile(bDokumen.files[0]));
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

  berkasForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    berkasError.classList.add("hidden");

    if (!bSetuju.checked) {
      berkasError.textContent = "Harap centang persetujuan pernyataan keaslian berkas sebelum mengirim.";
      berkasError.classList.remove("hidden");
      return;
    }

    const profile = authCtx?.profile || {};
    const draft = readDraft();
    const prevReg = existingReg?.pendaftaran;

    if (prevReg && prevReg.status === "DITOLAK") {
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
            no_whatsapp: prevReg.no_whatsapp || profile.no_whatsapp,
            email: prevReg.email || profile.email,
            asal_sekolah: draft.asal_sekolah || prevReg.asal_sekolah,
            posisi_bermain: draft.posisi_bermain || prevReg.posisi_bermain,
            nama_wali: draft.nama_wali || prevReg.nama_wali,
            hubungan_wali: draft.hubungan_wali || prevReg.hubungan_wali,
            kontak_wali: draft.kontak_wali || prevReg.kontak_wali,
            email_wali: draft.email_wali ?? prevReg.email_wali,
          },
          { pasFotoFile: selectedPasFotoFile, dokumenFile: selectedDokumenFile }
        );
        sessionStorage.removeItem(DRAFT_STORAGE_KEY);
        showToast("Perbaikan berkas berhasil dikirim ulang!");
        setTimeout(() => window.location.replace("status-pendaftaran.html"), 1000);
      } catch (err) {
        berkasError.textContent = getFriendlyErrorMessage(err);
        berkasError.classList.remove("hidden");
      } finally {
        submitBtn.disabled = false;
      }
      return;
    }

    // Jika pendaftaran baru tapi data diri langkah 1 belum terisi, arahkan ke formulir lengkap
    if (!draft.nama_lengkap || !draft.tanggal_lahir || !draft.nama_wali) {
      showToast("Silakan lengkapi Data Diri dan Data Wali terlebih dahulu.");
      setTimeout(() => window.location.replace("formulir.html"), 900);
      return;
    }

    submitBtn.disabled = true;
    try {
      await submitRegistration(
        {
          ...draft,
          no_whatsapp: profile.no_whatsapp || draft.kontak_wali,
          email: profile.email,
        },
        { pasFotoFile: selectedPasFotoFile, dokumenFile: selectedDokumenFile }
      );
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      showToast("Pendaftaran berhasil dikirim!");
      setTimeout(() => window.location.replace("status-pendaftaran.html"), 1000);
    } catch (err) {
      berkasError.textContent = getFriendlyErrorMessage(err);
      berkasError.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
    }
  });
}

async function initFormPages() {
  const isFormPage =
    document.getElementById("multiStepRegForm") ||
    document.getElementById("ortuStandaloneForm") ||
    document.getElementById("berkasStandaloneForm");

  if (!isFormPage) return;
  if (!isSupabaseConfigured()) {
    showToast("Konfigurasi Supabase belum diisi di assets/js/supabase-config.js.");
    return;
  }

  const authCtx = await requireAuth("login.html");
  if (!authCtx) return;

  await initMultiStepForm(authCtx);
  await initStandaloneOrtuForm();
  await initStandaloneBerkasForm(authCtx);
}

document.addEventListener("DOMContentLoaded", initFormPages);
