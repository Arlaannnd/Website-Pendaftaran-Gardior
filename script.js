const toast = document.getElementById("toast") || document.getElementById("toastMsg");
let toastTimer = null;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 3500);
}

const EYE_OPEN_PATHS =
  '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
const EYE_CLOSED_PATHS =
  '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';

function bindPasswordToggle(btn, input, svgEl) {
  if (!btn || !input || !svgEl) return;
  btn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    svgEl.innerHTML = isHidden ? EYE_CLOSED_PATHS : EYE_OPEN_PATHS;
  });
}

/* =========================================================
 * 0A. Halaman Masuk (login.html)
 * ======================================================= */
const loginPageForm = document.getElementById("loginPageForm");
if (loginPageForm) {
  const authIdentifier = document.getElementById("authIdentifier");
  const authPassword = document.getElementById("authPassword");
  const togglePassword = document.getElementById("togglePassword");
  const eyeIcon = document.getElementById("eyeIcon");

  bindPasswordToggle(togglePassword, authPassword, eyeIcon);

  loginPageForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = authIdentifier.value.trim();

    localStorage.setItem(
      "gardior_user",
      JSON.stringify({
        nama: "Anggota Gardior FA",
        email: email || "member@gardiorfa.id",
        kelompok: "U-13",
      })
    );

    window.location.href = "dashboard.html";
  });
}

/* =========================================================
 * 0B. Halaman Daftar Akun (register.html)
 * ======================================================= */
const registerPageForm = document.getElementById("registerPageForm");
if (registerPageForm) {
  const regNama = document.getElementById("regNama");
  const regEmail = document.getElementById("regEmail");
  const regWhatsapp = document.getElementById("regWhatsapp");
  const regPassword = document.getElementById("regPassword");
  const regConfirmPassword = document.getElementById("regConfirmPassword");
  const regErrorMsg = document.getElementById("regErrorMsg");

  document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    const targetInput = document.getElementById(btn.dataset.togglePassword);
    const svgEl = btn.querySelector("svg");
    bindPasswordToggle(btn, targetInput, svgEl);
  });

  registerPageForm.addEventListener("submit", (e) => {
    e.preventDefault();
    regErrorMsg.classList.add("hidden");

    if (regPassword.value.length < 8) {
      regErrorMsg.textContent = "Kata sandi minimal harus 8 karakter.";
      regErrorMsg.classList.remove("hidden");
      return;
    }

    if (regPassword.value !== regConfirmPassword.value) {
      regErrorMsg.textContent = "Konfirmasi kata sandi tidak cocok.";
      regErrorMsg.classList.remove("hidden");
      return;
    }

    localStorage.setItem(
      "gardior_user",
      JSON.stringify({
        nama: regNama.value.trim() || "Anggota Gardior FA",
        email: regEmail.value.trim(),
        whatsapp: regWhatsapp.value.trim(),
        kelompok: "U-13",
      })
    );

    window.location.href = "dashboard.html";
  });
}

/* =========================================================
 * 1. Halaman Beranda Sebelum Login (index.html)
 * ======================================================= */
const authModal = document.getElementById("authModal");
if (authModal) {
  const modalClose = document.getElementById("modalClose");
  const modalTitle = document.getElementById("modalTitle");
  const modalSubtitle = document.getElementById("modalSubtitle");
  const modalSubmitBtn = document.getElementById("modalSubmitBtn");
  const modalSwitchText = document.getElementById("modalSwitchText");
  const modalSwitchBtn = document.getElementById("modalSwitchBtn");
  const nameFieldGroup = document.getElementById("nameFieldGroup");
  const ageGroupField = document.getElementById("ageGroupField");
  const authForm = document.getElementById("authForm");
  const btnLogin = document.getElementById("btnLogin");
  const btnRegister = document.getElementById("btnRegister");

  let currentMode = "register";

  function openModal(mode) {
    currentMode = mode;
    const isRegister = mode === "register";

    modalTitle.textContent = isRegister
      ? "Daftar Akun Gardior FA"
      : "Masuk ke Portal Gardior FA";
    modalSubtitle.textContent = isRegister
      ? "Lengkapi data awal untuk membuat akun anggota baru."
      : "Masukkan email/WhatsApp dan kata sandi akun Anda.";
    modalSubmitBtn.textContent = isRegister
      ? "Buat Akun & Lanjutkan"
      : "Masuk Sekarang";
    modalSwitchText.textContent = isRegister
      ? "Sudah punya akun?"
      : "Belum memiliki akun?";
    modalSwitchBtn.textContent = isRegister ? "Masuk di sini" : "Daftar sekarang";

    nameFieldGroup.classList.toggle("hidden", !isRegister);
    ageGroupField.classList.toggle("hidden", !isRegister);
    document.getElementById("inputNama").required = isRegister;

    authModal.classList.remove("hidden");
  }

  function closeModal() {
    authModal.classList.add("hidden");
  }

  btnLogin.addEventListener("click", () => openModal("login"));
  btnRegister.addEventListener("click", () => openModal("register"));

  document.querySelectorAll("[data-open-register]").forEach((btn) => {
    btn.addEventListener("click", () => openModal("register"));
  });

  modalClose.addEventListener("click", closeModal);
  authModal.addEventListener("click", (e) => {
    if (e.target === authModal) closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !authModal.classList.contains("hidden")) {
      closeModal();
    }
  });

  modalSwitchBtn.addEventListener("click", () => {
    openModal(currentMode === "register" ? "login" : "register");
  });

  authForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const nama = document.getElementById("inputNama").value.trim();
    const email = document.getElementById("inputEmail").value.trim();
    const kelompok = document.getElementById("inputKelompok").value;

    localStorage.setItem(
      "gardior_user",
      JSON.stringify({
        nama: nama || "Anggota Gardior FA",
        email: email || "member@gardiorfa.id",
        kelompok: kelompok || "U-13",
      })
    );

    window.location.href = "dashboard.html";
  });
}

/* =========================================================
 * 2. Halaman Setelah Login (dashboard.html)
 * ======================================================= */
const studentFormModal = document.getElementById("studentFormModal");
if (studentFormModal) {
  const btnProfile = document.getElementById("btnProfile");
  const btnNotifications = document.getElementById("btnNotifications");
  const profilePopover = document.getElementById("profilePopover");
  const notifPopover = document.getElementById("notifPopover");
  const btnLogout = document.getElementById("btnLogout");
  const btnOpenFormFromMenu = document.getElementById("btnOpenFormFromMenu");
  const studentModalClose = document.getElementById("studentModalClose");
  const studentForm = document.getElementById("studentForm");
  const memberDisplayName = document.getElementById("memberDisplayName");
  const memberDisplayMeta = document.getElementById("memberDisplayMeta");
  const notifBody = document.getElementById("notifBody");

  try {
    const saved = JSON.parse(localStorage.getItem("gardior_user") || "null");
    if (saved) {
      memberDisplayName.textContent = saved.nama;
      memberDisplayMeta.textContent = `${saved.email} • ${saved.kelompok}`;
      const siswaNamaInput = document.getElementById("siswaNama");
      if (siswaNamaInput && saved.nama !== "Anggota Gardior FA") {
        siswaNamaInput.value = saved.nama;
      }
      const siswaUsiaSelect = document.getElementById("siswaUsia");
      if (siswaUsiaSelect && saved.kelompok) {
        siswaUsiaSelect.value = saved.kelompok;
      }
    }
  } catch (_) {}

  function closePopovers() {
    profilePopover.classList.add("hidden");
    notifPopover.classList.add("hidden");
  }

  function openStudentModal() {
    closePopovers();
    studentFormModal.classList.remove("hidden");
  }

  function closeStudentModal() {
    studentFormModal.classList.add("hidden");
  }

  btnProfile.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = profilePopover.classList.contains("hidden");
    closePopovers();
    if (willOpen) profilePopover.classList.remove("hidden");
  });

  btnNotifications.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = notifPopover.classList.contains("hidden");
    closePopovers();
    if (willOpen) notifPopover.classList.remove("hidden");
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".nav-icon-wrap")) {
      closePopovers();
    }
  });

  document.querySelectorAll("[data-open-member-form]").forEach((btn) => {
    btn.addEventListener("click", openStudentModal);
  });

  if (btnOpenFormFromMenu) {
    btnOpenFormFromMenu.addEventListener("click", openStudentModal);
  }
  if (studentModalClose) {
    studentModalClose.addEventListener("click", closeStudentModal);
  }
  studentFormModal.addEventListener("click", (e) => {
    if (e.target === studentFormModal) closeStudentModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closePopovers();
      closeStudentModal();
    }
  });

  btnLogout.addEventListener("click", () => {
    localStorage.removeItem("gardior_user");
    window.location.href = "index.html";
  });

  // Tampilkan status notifikasi jika formulir pendaftaran sudah dikirim
  try {
    const submittedForm = JSON.parse(localStorage.getItem("gardior_registration") || "null");
    if (submittedForm && notifBody) {
      notifBody.innerHTML = `Formulir atas nama <strong>${submittedForm.nama}</strong> (${submittedForm.posisi}) sedang menunggu verifikasi data oleh tim admin.`;
    }
  } catch (_) {}
}

/* =========================================================
 * 3. Halaman Formulir Pendaftaran 3 Langkah (formulir.html)
 * ======================================================= */
const multiStepRegForm = document.getElementById("multiStepRegForm");
if (multiStepRegForm) {
  const stepPanels = document.querySelectorAll("[data-step-panel]");
  const stepIndicators = document.querySelectorAll("[data-step-indicator]");
  const stepLines = document.querySelectorAll("[data-step-line]");
  const regStepLabel = document.getElementById("regStepLabel");
  const regStepPill = document.getElementById("regStepPill");
  const btnPrevStep = document.getElementById("btnPrevStep");
  const btnNextStep = document.getElementById("btnNextStep");
  const btnSubmitReg = document.getElementById("btnSubmitReg");
  const regStepError = document.getElementById("regStepError");

  const STEP_META = {
    1: {
      label: "LANGKAH 1 : DATA DIRI",
      nextText: "Lanjut ke Orang Tua/Wali",
    },
    2: {
      label: "LANGKAH 2 : DATA ORANG TUA/WALI",
      nextText: "Lanjut ke Berkas",
    },
    3: {
      label: "LANGKAH 3 : VERIFIKASI BERKAS",
      nextText: "",
    },
  };

  let currentStep = 1;

  // Mendukung parameter ?step=2 atau ?step=3
  const formParams = new URLSearchParams(window.location.search);
  const initialStep = Number(formParams.get("step"));

  // Prefill nama jika user baru mendaftar
  try {
    const saved = JSON.parse(localStorage.getItem("gardior_user") || "null");
    if (saved) {
      const fNama = document.getElementById("fNama");
      if (fNama && saved.nama && saved.nama !== "Anggota Gardior FA") {
        fNama.value = saved.nama;
      }
      const fWaliWa = document.getElementById("fWaliWa");
      if (fWaliWa && saved.whatsapp) {
        fWaliWa.value = saved.whatsapp;
      }
    }
  } catch (_) {}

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
    if (STEP_META[step].nextText) {
      btnNextStep.textContent = STEP_META[step].nextText;
    }
  }

  function validateStep(step) {
    const activePanel = document.querySelector(`[data-step-panel="${step}"]`);
    const requiredInputs = activePanel.querySelectorAll("[required]");

    for (const el of requiredInputs) {
      if (el.type === "checkbox" && !el.checked) {
        regStepError.textContent = "Harap centang persetujuan pernyataan data sebelum mengirim.";
        regStepError.classList.remove("hidden");
        return false;
      }
      if (el.type === "file" && (!el.files || el.files.length === 0)) {
        regStepError.textContent = "Harap unggah seluruh berkas persyaratan yang wajib diisi (*).";
        regStepError.classList.remove("hidden");
        return false;
      }
      if (el.type !== "checkbox" && el.type !== "file" && !el.value.trim()) {
        regStepError.textContent = "Harap lengkapi seluruh kolom bertanda (*) sebelum melanjutkan.";
        regStepError.classList.remove("hidden");
        el.focus();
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

  const fPasFoto = document.getElementById("fPasFoto");
  const fDokumen = document.getElementById("fDokumen");
  const btnGantiFPasFoto = document.getElementById("btnGantiFPasFoto");
  const btnBrowseFDokumen = document.getElementById("btnBrowseFDokumen");
  const btnGantiFDokumen = document.getElementById("btnGantiFDokumen");
  const fDokumenDropzone = document.getElementById("fDokumenDropzone");
  const fDokumenPreviewCard = document.getElementById("fDokumenPreviewCard");

  if (btnGantiFPasFoto) {
    btnGantiFPasFoto.addEventListener("click", () => fPasFoto.click());
  }
  if (btnBrowseFDokumen) {
    btnBrowseFDokumen.addEventListener("click", () => fDokumen.click());
  }
  if (btnGantiFDokumen) {
    btnGantiFDokumen.addEventListener("click", () => fDokumen.click());
  }

  fPasFoto.addEventListener("change", () => {
    const file = fPasFoto.files[0];
    if (!file) return;
    document.getElementById("fPasFotoName").textContent = file.name;
    document.getElementById("fPasFotoSize").textContent =
      `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    const thumb = document.getElementById("fPasFotoThumb");
    if (thumb) thumb.src = URL.createObjectURL(file);
  });

  function applyFDokumenFile(file) {
    if (!file) return;
    document.getElementById("fDokumenName").textContent = file.name;
    document.getElementById("fDokumenSize").textContent =
      `${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1)} MB`;
    fDokumenDropzone.classList.add("hidden");
    fDokumenPreviewCard.classList.remove("hidden");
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
      const file = e.dataTransfer.files[0];
      if (file) applyFDokumenFile(file);
    });
  }

  multiStepRegForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!validateStep(3)) return;

    localStorage.setItem(
      "gardior_registration",
      JSON.stringify({
        nama: document.getElementById("fNama").value.trim(),
        gender: document.getElementById("fGender").value,
        posisi: document.getElementById("fPosisi").value,
        tempatLahir: document.getElementById("fTempatLahir").value.trim(),
        tanggalLahir: document.getElementById("fTanggalLahir").value.trim(),
        sekolah: document.getElementById("fSekolah").value.trim(),
        alamat: document.getElementById("fAlamat").value.trim(),
        waliNama: document.getElementById("fWaliNama").value.trim(),
        waliHubungan: document.getElementById("fWaliHubungan").value,
        waliWa: document.getElementById("fWaliWa").value.trim(),
        waliEmail: document.getElementById("fWaliEmail")?.value.trim() || "",
      })
    );

    showToast("Pendaftaran berhasil dikirim! Mengalihkan ke beranda anggota...");
    setTimeout(() => {
      window.location.href = "dashboard.html";
    }, 1000);
  });

  if (initialStep >= 1 && initialStep <= 3) {
    renderStep(initialStep);
  }
}

/* =========================================================
 * 3B. Halaman Standalone Formulir Ortu (formulir-ortu.html)
 * ======================================================= */
const ortuStandaloneForm = document.getElementById("ortuStandaloneForm");
if (ortuStandaloneForm) {
  const ortuError = document.getElementById("ortuError");

  ortuStandaloneForm.addEventListener("submit", (e) => {
    e.preventDefault();
    ortuError.classList.add("hidden");

    const waliNama = document.getElementById("oWaliNama").value.trim();
    const waliHubungan = document.getElementById("oWaliHubungan").value;
    const waliWa = document.getElementById("oWaliWa").value.trim();
    const waliEmail = document.getElementById("oWaliEmail").value.trim();

    if (!waliNama || !waliWa) {
      ortuError.textContent = "Harap lengkapi kolom bertanda (*) sebelum melanjutkan.";
      ortuError.classList.remove("hidden");
      return;
    }

    localStorage.setItem(
      "gardior_ortu",
      JSON.stringify({ waliNama, waliHubungan, waliWa, waliEmail })
    );

    window.location.href = "formulir-berkas.html";
  });
}

/* =========================================================
 * 3C. Halaman Standalone Formulir Berkas (formulir-berkas.html)
 * ======================================================= */
const berkasStandaloneForm = document.getElementById("berkasStandaloneForm");
if (berkasStandaloneForm) {
  const bPasFoto = document.getElementById("bPasFoto");
  const bDokumen = document.getElementById("bDokumen");
  const btnGantiPasFoto = document.getElementById("btnGantiPasFoto");
  const btnBrowseDokumen = document.getElementById("btnBrowseDokumen");
  const btnGantiDokumen = document.getElementById("btnGantiDokumen");
  const dokumenDropzone = document.getElementById("dokumenDropzone");
  const dokumenPreviewCard = document.getElementById("dokumenPreviewCard");
  const bSetuju = document.getElementById("bSetuju");
  const berkasError = document.getElementById("berkasError");

  btnGantiPasFoto.addEventListener("click", () => bPasFoto.click());
  btnBrowseDokumen.addEventListener("click", () => bDokumen.click());
  btnGantiDokumen.addEventListener("click", () => bDokumen.click());

  bPasFoto.addEventListener("change", () => {
    const file = bPasFoto.files[0];
    if (!file) return;
    document.getElementById("bPasFotoName").textContent = file.name;
    document.getElementById("bPasFotoSize").textContent =
      `${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1)} MB`;
    document.getElementById("bPasFotoThumb").src = URL.createObjectURL(file);
  });

  function applyBDokumenFile(file) {
    if (!file) return;
    document.getElementById("bDokumenName").textContent = file.name;
    document.getElementById("bDokumenSize").textContent =
      `${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1)} MB`;
    dokumenDropzone.classList.add("hidden");
    dokumenPreviewCard.classList.remove("hidden");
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
  dokumenDropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer.files[0];
    if (file) applyBDokumenFile(file);
  });

  berkasStandaloneForm.addEventListener("submit", (e) => {
    e.preventDefault();
    berkasError.classList.add("hidden");

    if (!bSetuju.checked) {
      berkasError.textContent =
        "Harap centang persetujuan pernyataan keaslian berkas sebelum mengirim.";
      berkasError.classList.remove("hidden");
      return;
    }

    const savedUser = JSON.parse(localStorage.getItem("gardior_user") || "{}");
    localStorage.setItem(
      "gardior_registration",
      JSON.stringify({
        nama: savedUser.nama || "Muhammad Rafi",
        posisi: "Flank (Sayap)",
        pasFoto: document.getElementById("bPasFotoName").textContent,
        dokumen: dokumenPreviewCard.classList.contains("hidden")
          ? "Belum diunggah"
          : document.getElementById("bDokumenName").textContent,
      })
    );

    showToast("Pendaftaran berhasil dikirim! Mengalihkan ke beranda anggota...");
    setTimeout(() => {
      window.location.href = "dashboard.html";
    }, 1000);
  });
}


/* =========================================================
 * 4. Status Pendaftaran (status-pendaftaran.html)
 * ======================================================= */
(function () {
  const pageStatus = document.querySelector('.page-status');
  if (!pageStatus) return;

  // Populate student name from localStorage
  const savedUser = JSON.parse(localStorage.getItem('gardior_user') || '{}');
  const nameEl = document.getElementById('spStudentName');
  if (nameEl && savedUser.nama) {
    nameEl.textContent = savedUser.nama;
  }

  // Profile button → profil.html
  const spProfileBtn = document.getElementById('spProfileBtn');
  if (spProfileBtn) {
    spProfileBtn.addEventListener('click', () => {
      window.location.href = 'profil.html';
    });
  }

  // Notif button → no-op for now
  const spNotifBtn = document.getElementById('spNotifBtn');
  if (spNotifBtn) {
    spNotifBtn.addEventListener('click', () => {
      showToast('Tidak ada notifikasi baru.');
    });
  }
})();


/* =========================================================
 * 5. Notifikasi (notifikasi.html)
 * ======================================================= */
(function () {
  const pageNotif = document.querySelector('.page-notif');
  if (!pageNotif) return;

  // Profile button → profil.html
  const nProfileBtn = document.getElementById('nProfileBtn');
  if (nProfileBtn) {
    nProfileBtn.addEventListener('click', () => {
      window.location.href = 'profil.html';
    });
  }

  // Form / document button → formulir.html
  const nFormBtn = document.getElementById('nFormBtn');
  if (nFormBtn) {
    nFormBtn.addEventListener('click', () => {
      window.location.href = 'formulir.html';
    });
  }

  // Keyboard enter/space on notification items
  document.querySelectorAll('.notif-item').forEach((item) => {
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        item.click();
      }
    });
  });
})();


/* =========================================================
 * 6. Profil Pengguna (profil.html)
 * ======================================================= */
(function () {
  const pageProf = document.querySelector('.page-profil');
  if (!pageProf) return;

  // Populate name + initials from localStorage
  const savedUser = JSON.parse(localStorage.getItem('gardior_user') || '{}');
  const nameEl = document.getElementById('profilName');
  const avatarEl = document.getElementById('profilAvatar');

  if (savedUser.nama) {
    if (nameEl) nameEl.textContent = savedUser.nama;
    if (avatarEl) {
      const parts = savedUser.nama.trim().split(' ');
      const initials = parts.length >= 2
        ? parts[0][0] + parts[parts.length - 1][0]
        : parts[0].substring(0, 2);
      avatarEl.textContent = initials.toUpperCase();
    }
  }

  // Logout button
  const logoutBtn = document.getElementById('profilLogoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      localStorage.removeItem('gardior_user');
      localStorage.removeItem('gardior_ortu');
      localStorage.removeItem('gardior_registration');
      showToast('Berhasil keluar. Sampai jumpa!');
      setTimeout(() => {
        window.location.href = 'index.html';
      }, 1000);
    });
  }
})();


/* =========================================================
 * 7. Edit Akun (edit-akun.html)
 * ======================================================= */
(function () {
  const editForm = document.getElementById('editAkunForm');
  if (!editForm) return;

  const eaError = document.getElementById('eaError');

  // Pre-fill from localStorage
  const savedUser = JSON.parse(localStorage.getItem('gardior_user') || '{}');
  const namaEl = document.getElementById('eaNama');
  const emailEl = document.getElementById('eaEmail');
  const waEl = document.getElementById('eaWa');
  if (namaEl && savedUser.nama) namaEl.value = savedUser.nama;
  if (emailEl && savedUser.email) emailEl.value = savedUser.email;
  if (waEl && savedUser.wa) waEl.value = savedUser.wa;

  // Password toggle for all 3 fields
  editForm.querySelectorAll('.input-icon-right').forEach((btn) => {
    const inp = document.getElementById(btn.dataset.target);
    const svgEl = btn.querySelector('svg');
    bindPasswordToggle(btn, inp, svgEl);
  });

  // Batal → back to profil
  const batalBtn = document.getElementById('eaBatalBtn');
  if (batalBtn) {
    batalBtn.addEventListener('click', () => {
      window.location.href = 'profil.html';
    });
  }

  // Submit
  editForm.addEventListener('submit', (e) => {
    e.preventDefault();
    eaError.classList.add('hidden');

    const nama = document.getElementById('eaNama').value.trim();
    const email = document.getElementById('eaEmail').value.trim();
    const wa = document.getElementById('eaWa').value.trim();
    const oldPass = document.getElementById('eaOldPass').value;
    const newPass = document.getElementById('eaNewPass').value;
    const confirmPass = document.getElementById('eaConfirmPass').value;

    if (!nama || !email || !wa) {
      eaError.textContent = 'Harap lengkapi semua kolom bertanda (*).';
      eaError.classList.remove('hidden');
      return;
    }

    if (newPass && newPass.length < 8) {
      eaError.textContent = 'Kata sandi baru minimal 8 karakter.';
      eaError.classList.remove('hidden');
      return;
    }

    if (newPass && newPass !== confirmPass) {
      eaError.textContent = 'Konfirmasi kata sandi tidak cocok dengan kata sandi baru.';
      eaError.classList.remove('hidden');
      return;
    }

    // Save updated user data
    const updatedUser = { ...savedUser, nama, email, wa };
    localStorage.setItem('gardior_user', JSON.stringify(updatedUser));

    showToast('Perubahan akun berhasil disimpan!');
    setTimeout(() => {
      window.location.href = 'profil.html';
    }, 1000);
  });
})();


/* =========================================================
 * 8. Beranda Admin (admin-beranda.html)
 * ======================================================= */
(function () {
  const adminHome = document.querySelector(".page-admin-home");
  if (!adminHome) return;

  const modal = document.getElementById("adminEditModal");
  const modalTitle = document.getElementById("adminEditModalTitle");
  const modalSub = document.getElementById("adminEditModalSub");
  const fieldsWrap = document.getElementById("adminEditFields");
  const editForm = document.getElementById("adminEditForm");
  const closeBtn = document.getElementById("adminEditModalClose");
  const cancelBtn = document.getElementById("adminEditCancel");

  let activeSection = null;

  const savedContent = JSON.parse(localStorage.getItem("gardior_admin_home") || "{}");

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applySavedContent() {
    if (savedContent.heroTitle) {
      document.getElementById("adminHeroTitle").innerHTML = savedContent.heroTitle
        .split("\n")
        .map((line) => escapeHtml(line))
        .join("<br />");
    }
    if (savedContent.heroDesc) {
      document.getElementById("adminHeroDesc").textContent = savedContent.heroDesc;
    }
    if (savedContent.lokasi) document.getElementById("adminLokasiText").textContent = savedContent.lokasi;
    if (savedContent.u9) document.getElementById("adminJadwalU9").textContent = savedContent.u9;
    if (savedContent.u11) document.getElementById("adminJadwalU11").textContent = savedContent.u11;
    if (savedContent.u13) document.getElementById("adminJadwalU13").textContent = savedContent.u13;
    if (savedContent.u16) document.getElementById("adminJadwalU16").textContent = savedContent.u16;
    if (savedContent.musim) document.getElementById("adminMusimText").textContent = savedContent.musim;
    if (savedContent.feeDaftar) document.getElementById("adminFeeDaftar").textContent = savedContent.feeDaftar;
    if (savedContent.feeSpp) document.getElementById("adminFeeSpp").textContent = savedContent.feeSpp;
    if (savedContent.feeHtm) document.getElementById("adminFeeHtm").textContent = savedContent.feeHtm;
    if (savedContent.feeJersey) document.getElementById("adminFeeJersey").textContent = savedContent.feeJersey;
  }

  applySavedContent();

  function openEditModal(section) {
    activeSection = section;
    fieldsWrap.innerHTML = "";

    if (section === "hero") {
      modalTitle.textContent = "Edit Hero Beranda";
      modalSub.textContent = "Perbarui judul utama dan deskripsi pengantar.";
      const currentTitle = document
        .getElementById("adminHeroTitle")
        .innerHTML.replace(/<br\s*\/?>/gi, "\n")
        .replace(/\s+\n/g, "\n")
        .replace(/\n\s+/g, "\n")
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
      modalSub.textContent = "Perbarui lokasi dan jadwal latihan masing-masing kelompok usia.";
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
          <label for="editU16">Jadwal U-16</label>
          <input id="editU16" type="text" value="${escapeHtml(document.getElementById("adminJadwalU16").textContent.trim())}" required />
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
          <label for="editFeeDaftar">Biaya Pendaftaran</label>
          <input id="editFeeDaftar" type="text" value="${escapeHtml(document.getElementById("adminFeeDaftar").textContent.trim())}" required />
        </div>
        <div class="form-group">
          <label for="editFeeSpp">SPP Bulanan</label>
          <input id="editFeeSpp" type="text" value="${escapeHtml(document.getElementById("adminFeeSpp").textContent.trim())}" required />
        </div>
        <div class="form-group">
          <label for="editFeeHtm">HTM Lapangan</label>
          <input id="editFeeHtm" type="text" value="${escapeHtml(document.getElementById("adminFeeHtm").textContent.trim())}" required />
        </div>
        <div class="form-group">
          <label for="editFeeJersey">Jersey Latihan/Tanding</label>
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

  closeBtn.addEventListener("click", closeEditModal);
  cancelBtn.addEventListener("click", closeEditModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeEditModal();
  });

  editForm.addEventListener("submit", (e) => {
    e.preventDefault();

    if (activeSection === "hero") {
      savedContent.heroTitle = document.getElementById("editHeroTitle").value.trim();
      savedContent.heroDesc = document.getElementById("editHeroDesc").value.trim();
    } else if (activeSection === "info") {
      savedContent.lokasi = document.getElementById("editLokasi").value.trim();
      savedContent.u9 = document.getElementById("editU9").value.trim();
      savedContent.u11 = document.getElementById("editU11").value.trim();
      savedContent.u13 = document.getElementById("editU13").value.trim();
      savedContent.u16 = document.getElementById("editU16").value.trim();
    } else if (activeSection === "fee") {
      savedContent.musim = document.getElementById("editMusim").value.trim();
      savedContent.feeDaftar = document.getElementById("editFeeDaftar").value.trim();
      savedContent.feeSpp = document.getElementById("editFeeSpp").value.trim();
      savedContent.feeHtm = document.getElementById("editFeeHtm").value.trim();
      savedContent.feeJersey = document.getElementById("editFeeJersey").value.trim();
    }

    localStorage.setItem("gardior_admin_home", JSON.stringify(savedContent));
    applySavedContent();
    closeEditModal();
    showToast("Perubahan beranda berhasil disimpan!");
  });
})();


/* =========================================================
 * 9. Dasbor Admin (admin-dashboard.html)
 * ======================================================= */
(function () {
  const listEl = document.getElementById("adApplicantList");
  if (!listEl) return;

  const searchInput = document.getElementById("adSearchInput");
  const emptyState = document.getElementById("adEmptyState");
  const filterBtns = document.querySelectorAll(".ad-filter-pill");

  let activeFilter = "all";
  let anggotaCount = 28;

  const applicants = [
    {
      id: "raka",
      initials: "RP",
      nama: "Raka Pratama",
      tgl: "10 Nov 2026",
      status: "menunggu",
      statusLabel: "Menunggu Verifikasi",
      reason: "",
      archive: false,
    },
    {
      id: "dimas",
      initials: "DA",
      nama: "Dimas Aryo",
      tgl: "9 Nov 2026",
      status: "disetujui",
      statusLabel: "Disetujui",
      reason: "",
      archive: false,
    },
    {
      id: "alif",
      initials: "AH",
      nama: "Alif Hidayat",
      tgl: "8 Nov 2026",
      status: "dihubungi",
      statusLabel: "Sudah Dihubungi",
      reason: "",
      archive: false,
    },
    {
      id: "bagas",
      initials: "BW",
      nama: "Bagas Wicaksono",
      tgl: "7 Nov 2026",
      status: "selesai",
      statusLabel: "Selesai",
      reason: "",
      archive: false,
    },
    {
      id: "fajar",
      initials: "FN",
      nama: "Fajar Nugraha",
      tgl: "5 Nov 2026",
      status: "ditolak",
      statusLabel: "Ditolak",
      reason: "Alasan: Kuota Usia Penuh",
      archive: true,
    },
  ];

  const colorMap = {
    menunggu: "amber",
    disetujui: "cyan",
    dihubungi: "blue",
    selesai: "green",
    ditolak: "red",
  };

  function updateCounts() {
    const counts = { menunggu: 0, disetujui: 0, dihubungi: 0, selesai: 0, ditolak: 0 };
    applicants.forEach((a) => {
      if (counts[a.status] !== undefined) counts[a.status]++;
    });

    document.getElementById("countMenunggu").textContent = counts.menunggu;
    document.getElementById("countDisetujui").textContent = counts.disetujui;
    document.getElementById("countDihubungi").textContent = counts.dihubungi;
    document.getElementById("countSelesai").textContent = counts.selesai;
    document.getElementById("countDitolak").textContent = counts.ditolak;
    document.getElementById("adTabPendaftarCount").textContent = applicants.length;
    document.getElementById("adSummaryTotal").textContent = `${applicants.length} Pendaftar`;
    document.getElementById("adTabAnggotaCount").textContent = anggotaCount;
  }

  function renderActions(item) {
    if (item.status === "menunggu" || item.status === "ditolak") {
      return `<a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft ad-btn-soft--wide" data-view-id="${item.id}">Lihat</a>`;
    }
    if (item.status === "disetujui") {
      return `
        <button type="button" class="ad-btn ad-btn-wa" data-action="wa" data-id="${item.id}">Hubungi WA</button>
        <a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft" data-view-id="${item.id}">Lihat</a>
        <button type="button" class="ad-btn ad-btn-primary" data-action="confirm-pay" data-id="${item.id}">Konfirmasi Pembayaran</button>
      `;
    }
    if (item.status === "dihubungi") {
      return `
        <a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft" data-view-id="${item.id}">Lihat</a>
        <button type="button" class="ad-btn ad-btn-primary" data-action="confirm-pay" data-id="${item.id}">Konfirmasi Pembayaran</button>
      `;
    }
    if (item.status === "selesai") {
      return `
        <a href="admin-lihat-berkas.html?id=${item.id}" class="ad-btn ad-btn-soft" data-view-id="${item.id}">Lihat</a>
        <button type="button" class="ad-btn ad-btn-primary" data-action="join-member" data-id="${item.id}">Gabung Anggota</button>
      `;
    }
    return "";
  }

  function renderList() {
    const query = (searchInput.value || "").trim().toLowerCase();
    const filtered = applicants.filter((item) => {
      const matchFilter = activeFilter === "all" || item.status === activeFilter;
      const matchSearch = item.nama.toLowerCase().includes(query);
      return matchFilter && matchSearch;
    });

    listEl.innerHTML = "";
    emptyState.classList.toggle("hidden", filtered.length > 0);

    filtered.forEach((item) => {
      const tone = colorMap[item.status] || "blue";
      const card = document.createElement("article");
      card.className = "ad-card";
      card.innerHTML = `
        <div class="ad-card-left">
          <div class="ad-avatar ad-avatar-${tone}">${item.initials}</div>
          <div class="ad-info">
            <div class="ad-name-row">
              <span class="ad-name">${item.nama}</span>
              <span class="ad-badge ad-badge-${tone}">${item.statusLabel}</span>
              ${item.reason ? `<span class="ad-badge ad-badge-red">${item.reason}</span>` : ""}
            </div>
            <p class="ad-meta">
              Tgl daftar: ${item.tgl}${item.archive ? " &middot; <em>Arsip riwayat</em>" : ""}
            </p>
          </div>
        </div>
        <div class="ad-actions">
          ${renderActions(item)}
        </div>
      `;
      listEl.appendChild(card);
    });
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      filterBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      renderList();
    });
  });

  searchInput.addEventListener("input", renderList);

  listEl.addEventListener("click", (e) => {
    const viewLink = e.target.closest("[data-view-id]");
    if (viewLink) {
      const found = applicants.find((a) => a.id === viewLink.dataset.viewId);
      if (found) localStorage.setItem("gardior_selected_applicant", JSON.stringify(found));
      return;
    }

    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    const id = actionBtn.dataset.id;
    const idx = applicants.findIndex((a) => a.id === id);
    if (idx === -1) return;

    const action = actionBtn.dataset.action;
    if (action === "wa") {
      applicants[idx].status = "dihubungi";
      applicants[idx].statusLabel = "Sudah Dihubungi";
      showToast(`Status ${applicants[idx].nama} diubah menjadi Sudah Dihubungi.`);
    } else if (action === "confirm-pay") {
      applicants[idx].status = "selesai";
      applicants[idx].statusLabel = "Selesai";
      showToast(`Pembayaran ${applicants[idx].nama} dikonfirmasi!`);
    } else if (action === "join-member") {
      const joinedName = applicants[idx].nama;
      applicants.splice(idx, 1);
      anggotaCount += 1;
      showToast(`${joinedName} resmi ditambahkan ke daftar Anggota!`);
    }

    updateCounts();
    renderList();
  });

  updateCounts();
  renderList();
})();


/* =========================================================
 * 10. Kelola Anggota Admin (admin-kelola-anggota.html)
 * ======================================================= */
(function () {
  const memberListEl = document.getElementById("akMemberList");
  if (!memberListEl) return;

  const searchInput = document.getElementById("akSearchInput");
  const emptyState = document.getElementById("akEmptyState");
  const filterBtns = document.querySelectorAll(".ak-filter-pill");
  const showingText = document.getElementById("akShowingText");
  const loadMoreBtn = document.getElementById("akLoadMoreBtn");
  const loadMoreWrap = document.getElementById("akLoadMoreWrap");
  const exportBtn = document.getElementById("akExportBtn");

  let activeAge = "all";
  let visibleLimit = 4;

  // 28 total members (6 U-9, 8 U-11, 8 U-13, 6 U-17), starting with the 4 shown in design
  const members = [
    { id: "bagas", initials: "BW", nama: "Bagas Wicaksono", age: "U-13", gabung: "12 Nov 2026", posisi: "Pivot", sekolah: "SMPN 11 Tangerang" },
    { id: "rafi", initials: "MR", nama: "Muhammad Rafi", age: "U-11", gabung: "15 Jan 2025", posisi: "Flank (Sayap)", sekolah: "SDN 3 Ciledug" },
    { id: "kevin", initials: "KS", nama: "Kevin Sanjaya", age: "U-17", gabung: "08 Agu 2025", posisi: "Anchor", sekolah: "SMAN 3 Tangerang" },
    { id: "faiq", initials: "FA", nama: "Faiq Al-Ghifari", age: "U-9", gabung: "10 Mei 2024", posisi: "Kiper", sekolah: "SDIT Al-Azhar" },
    { id: "arya", initials: "AP", nama: "Arya Pratama", age: "U-13", gabung: "03 Feb 2026", posisi: "Flank", sekolah: "SMPN 5 Tangerang" },
    { id: "naufal", initials: "NR", nama: "Naufal Ramadhan", age: "U-11", gabung: "19 Mar 2025", posisi: "Pivot", sekolah: "SDN 2 Peninggilan" },
    { id: "zidan", initials: "ZM", nama: "Zidan Maulana", age: "U-17", gabung: "22 Jul 2025", posisi: "Flank", sekolah: "SMK Muhammadiyah 1" },
    { id: "rasya", initials: "RA", nama: "Rasya Aditya", age: "U-9", gabung: "14 Jun 2024", posisi: "Anchor", sekolah: "SDN 1 Larangan" },
    { id: "ilham", initials: "IK", nama: "Ilham Kurniawan", age: "U-13", gabung: "29 Jan 2026", posisi: "Kiper", sekolah: "SMPN 2 Ciledug" },
    { id: "damar", initials: "DS", nama: "Damar Saputra", age: "U-11", gabung: "11 Apr 2025", posisi: "Anchor", sekolah: "MIN 2 Tangerang" },
    { id: "farhan", initials: "FH", nama: "Farhan Hakim", age: "U-17", gabung: "05 Sep 2025", posisi: "Pivot", sekolah: "SMAN 12 Tangerang" },
    { id: "kenzie", initials: "KA", nama: "Kenzie Alfarizi", age: "U-9", gabung: "02 Ags 2024", posisi: "Flank", sekolah: "SDI Ar-Ridho" },
    { id: "bima", initials: "BS", nama: "Bima Sakti", age: "U-13", gabung: "18 Mar 2026", posisi: "Flank", sekolah: "SMPN 9 Tangerang" },
    { id: "gilang", initials: "GP", nama: "Gilang Permana", age: "U-11", gabung: "07 Mei 2025", posisi: "Kiper", sekolah: "SDN 4 Ciledug" },
    { id: "reno", initials: "RF", nama: "Reno Febriansyah", age: "U-17", gabung: "12 Okt 2025", posisi: "Flank", sekolah: "SMAN 4 Tangerang" },
    { id: "azzam", initials: "AF", nama: "Azzam Firdaus", age: "U-9", gabung: "20 Sep 2024", posisi: "Pivot", sekolah: "SDIT Cordova" },
    { id: "galih", initials: "GN", nama: "Galih Nugroho", age: "U-13", gabung: "25 Apr 2026", posisi: "Anchor", sekolah: "SMPN 14 Tangerang" },
    { id: "satria", initials: "SW", nama: "Satria Wibowo", age: "U-11", gabung: "16 Jun 2025", posisi: "Flank", sekolah: "SDN 7 Larangan" },
    { id: "yoga", initials: "YP", nama: "Yoga Prasetiyo", age: "U-17", gabung: "01 Nov 2025", posisi: "Kiper", sekolah: "SMKN 2 Tangerang" },
    { id: "malik", initials: "MI", nama: "Malik Ibrahim", age: "U-9", gabung: "11 Okt 2024", posisi: "Flank", sekolah: "SDN 6 Ciledug" },
    { id: "haikal", initials: "HR", nama: "Haikal Rizki", age: "U-13", gabung: "09 Mei 2026", posisi: "Pivot", sekolah: "SMP Islam Al-Ikhlas" },
    { id: "aditya", initials: "AN", nama: "Aditya Nugraha", age: "U-11", gabung: "28 Jul 2025", posisi: "Anchor", sekolah: "SDN 2 Sudimara" },
    { id: "rizky", initials: "RM", nama: "Rizky Maulana", age: "U-17", gabung: "19 Des 2025", posisi: "Anchor", sekolah: "SMAN 8 Tangerang" },
    { id: "keanu", initials: "KP", nama: "Keanu Putra", age: "U-9", gabung: "15 Nov 2024", posisi: "Flank", sekolah: "SDK Penabur" },
    { id: "taufik", initials: "TH", nama: "Taufik Hidayat", age: "U-13", gabung: "14 Jun 2026", posisi: "Flank", sekolah: "SMPN 3 Tangerang" },
    { id: "daffa", initials: "DA", nama: "Daffa Alamsyah", age: "U-11", gabung: "09 Ags 2025", posisi: "Pivot", sekolah: "SDN 1 Peninggilan" },
    { id: "fauzan", initials: "FA", nama: "Fauzan Azmi", age: "U-13", gabung: "21 Jul 2026", posisi: "Anchor", sekolah: "SMPN 6 Tangerang" },
    { id: "reyhan", initials: "RP", nama: "Reyhan Putra", age: "U-11", gabung: "27 Ags 2025", posisi: "Flank", sekolah: "SDN 5 Larangan" },
  ];

  const ageToneMap = {
    "U-9": "amber",
    "U-11": "cyan",
    "U-13": "green",
    "U-17": "purple",
  };

  function getFilteredMembers() {
    const q = (searchInput.value || "").trim().toLowerCase();
    return members.filter((m) => {
      const matchAge = activeAge === "all" || m.age === activeAge;
      const matchSearch = m.nama.toLowerCase().includes(q);
      return matchAge && matchSearch;
    });
  }

  function renderMembers() {
    const filtered = getFilteredMembers();
    const shown = filtered.slice(0, visibleLimit);

    memberListEl.innerHTML = "";
    emptyState.classList.toggle("hidden", filtered.length > 0);

    shown.forEach((m) => {
      const tone = ageToneMap[m.age] || "green";
      const card = document.createElement("article");
      card.className = "ad-card";
      card.innerHTML = `
        <div class="ad-card-left">
          <div class="ad-avatar ad-avatar-${tone}">${m.initials}</div>
          <div class="ad-info">
            <div class="ad-name-row">
              <span class="ad-name">${m.nama}</span>
              <span class="ad-badge ad-badge-${tone}">${m.age}</span>
            </div>
            <p class="ad-meta">Gabung ${m.gabung}</p>
          </div>
        </div>
        <div class="ad-actions">
          <a href="admin-lihat-anggota.html?id=${m.id}" class="ad-btn ak-btn-view" data-member-id="${m.id}">Lihat Anggota</a>
        </div>
      `;
      memberListEl.appendChild(card);
    });

    if (filtered.length === 0) {
      loadMoreWrap.classList.add("hidden");
    } else {
      loadMoreWrap.classList.remove("hidden");
      showingText.textContent = `Menampilkan ${shown.length} dari ${filtered.length} anggota`;
      loadMoreBtn.classList.toggle("hidden", shown.length >= filtered.length);
    }
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeAge = btn.dataset.age;
      visibleLimit = 4;
      filterBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      renderMembers();
    });
  });

  searchInput.addEventListener("input", () => {
    visibleLimit = 4;
    renderMembers();
  });

  loadMoreBtn.addEventListener("click", () => {
    visibleLimit += 8;
    renderMembers();
  });

  memberListEl.addEventListener("click", (e) => {
    const link = e.target.closest("[data-member-id]");
    if (!link) return;
    const found = members.find((m) => m.id === link.dataset.memberId);
    if (found) localStorage.setItem("gardior_selected_member", JSON.stringify(found));
  });

  exportBtn.addEventListener("click", () => {
    const rows = [
      ["No", "Nama Anggota", "Kelompok Usia", "Tanggal Gabung", "Posisi", "Asal Sekolah"],
      ...members.map((m, i) => [i + 1, m.nama, m.age, m.gabung, m.posisi, m.sekolah]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "data-anggota-gardior-fa.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Data ${members.length} anggota berhasil diunduh!`);
  });

  renderMembers();
})();


/* =========================================================
 * 11. Lihat Berkas Pendaftar (admin-lihat-berkas.html)
 * ======================================================= */
(function () {
  const detailPage = document.querySelector(".page-admin-detail");
  if (!detailPage) return;

  const statusBadge = document.getElementById("albStatusBadge");
  const statusText = document.getElementById("albStatusText");
  const docBadges = document.querySelectorAll("[data-doc-badge]");
  const btnRevisi = document.getElementById("albBtnRevisi");
  const btnApprove = document.getElementById("albBtnApprove");
  const noteArea = document.getElementById("albAdminNote");

  const previewModal = document.getElementById("albPreviewModal");
  const previewTitle = document.getElementById("albPreviewTitle");
  const previewSub = document.getElementById("albPreviewSub");
  const previewStage = document.getElementById("albPreviewStage");
  const previewClose = document.getElementById("albPreviewClose");

  // Populate from selected applicant only if navigated with ?id=
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get("id");
  const selected = JSON.parse(localStorage.getItem("gardior_selected_applicant") || "null");

  if (queryId && selected && selected.id === queryId) {
    document.getElementById("albName").textContent = selected.nama;
    document.getElementById("albAvatar").textContent = selected.initials;
    const slug = selected.nama.toLowerCase().replace(/\s+/g, "_");
    document.getElementById("albFotoName").textContent = `pas_foto_${slug}_2026.jpg`;
    document.getElementById("albKkName").textContent = `kk_akta_${slug}.pdf`;
  }

  function setStatus(type) {
    statusBadge.classList.remove("alb-status-pending", "alb-status-approved", "alb-status-rejected");
    if (type === "approved") {
      statusBadge.classList.add("alb-status-approved");
      statusText.textContent = "Disetujui";
      docBadges.forEach((b) => {
        b.classList.remove("is-revise");
        b.classList.add("is-valid");
        b.querySelector("span").textContent = "Tervalidasi";
      });
    } else if (type === "rejected") {
      statusBadge.classList.add("alb-status-rejected");
      statusText.textContent = "Perlu Revisi";
      docBadges.forEach((b) => {
        b.classList.remove("is-valid");
        b.classList.add("is-revise");
        b.querySelector("span").textContent = "Perlu Revisi";
      });
    }
  }

  btnApprove.addEventListener("click", () => {
    setStatus("approved");
    showToast("Berkas pendaftar berhasil disetujui!");
  });

  btnRevisi.addEventListener("click", () => {
    if (!noteArea.value.trim()) {
      showToast("Isi Catatan Verifikasi Admin terlebih dahulu sebelum meminta revisi.");
      noteArea.focus();
      return;
    }
    setStatus("rejected");
    showToast("Permintaan revisi berkas telah dikirim ke pendaftar.");
  });

  document.querySelectorAll("[data-preview]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.preview;
      if (kind === "foto") {
        previewTitle.textContent = "Pas Foto Calon Siswa (3×4)";
        previewSub.textContent = document.getElementById("albFotoName").textContent;
        previewStage.innerHTML = `<img src="assets/pasfoto-sample.png" alt="Pratinjau Pas Foto Calon Siswa" />`;
      } else {
        previewTitle.textContent = "KK / KIA / Akta Kelahiran";
        previewSub.textContent = document.getElementById("albKkName").textContent;
        previewStage.innerHTML = `
          <div style="width:100%;padding:22px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;text-align:left;font-size:13px;line-height:1.7;">
            <strong style="display:block;font-size:14px;margin-bottom:8px;color:#0f172a;">Kartu Identitas Anak / Kartu Keluarga (Simulasi Pratinjau)</strong>
            <div>Nama Siswa: <strong>${document.getElementById("albName").textContent}</strong></div>
            <div>Tempat, Tgl Lahir: <strong>Jakarta, 12 April 2009</strong></div>
            <div>Wali: <strong>Bambang Sudarsono, S.T.</strong></div>
            <div>Status Dokumen: <strong style="color:#0e5af2;">Terbaca Jelas · 2 Halaman</strong></div>
          </div>
        `;
      }
      previewModal.classList.remove("hidden");
    });
  });

  document.querySelectorAll("[data-download]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showToast(`Mengunduh ${btn.dataset.download}...`);
    });
  });

  previewClose.addEventListener("click", () => previewModal.classList.add("hidden"));
  previewModal.addEventListener("click", (e) => {
    if (e.target === previewModal) previewModal.classList.add("hidden");
  });
})();


/* =========================================================
 * 12. Lihat Anggota (admin-lihat-anggota.html)
 * ======================================================= */
(function () {
  const memberDetail = document.querySelector(".page-admin-member-detail");
  if (!memberDetail) return;

  const previewModal = document.getElementById("alaPreviewModal");
  const previewTitle = document.getElementById("alaPreviewTitle");
  const previewSub = document.getElementById("alaPreviewSub");
  const previewStage = document.getElementById("alaPreviewStage");
  const previewClose = document.getElementById("alaPreviewClose");

  const params = new URLSearchParams(window.location.search);
  const queryId = params.get("id");
  const selected = JSON.parse(localStorage.getItem("gardior_selected_member") || "null");

  if (queryId && selected && selected.id === queryId) {
    document.getElementById("alaName").textContent = selected.nama;
    document.getElementById("alaAvatar").textContent = selected.initials;
    document.getElementById("alaMeta").innerHTML = `Kelompok ${selected.age} &middot; <span class="profil-meta-blue">${selected.posisi}</span>`;
    document.getElementById("alaSekolah").textContent = selected.sekolah;
    document.getElementById("alaPosisi").textContent = selected.posisi;
    const slug = selected.nama.toLowerCase().replace(/\s+/g, "_");
    document.getElementById("alaFotoName").textContent = `pas_foto_${slug}_2026.jpg`;
    document.getElementById("alaKkName").textContent = `kk_akta_${slug}.pdf`;
  }

  document.querySelectorAll("[data-ala-preview]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.alaPreview;
      if (kind === "foto") {
        previewTitle.textContent = "Pas Foto Anggota (3×4)";
        previewSub.textContent = document.getElementById("alaFotoName").textContent;
        previewStage.innerHTML = `<img src="assets/pasfoto-sample.png" alt="Pratinjau Pas Foto Anggota" />`;
      } else {
        previewTitle.textContent = "KK / KIA / Akta Kelahiran";
        previewSub.textContent = document.getElementById("alaKkName").textContent;
        previewStage.innerHTML = `
          <div style="width:100%;padding:22px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;text-align:left;font-size:13px;line-height:1.7;">
            <strong style="display:block;font-size:14px;margin-bottom:8px;color:#0f172a;">Kartu Identitas Anak / Kartu Keluarga (Simulasi Pratinjau)</strong>
            <div>Nama Anggota: <strong>${document.getElementById("alaName").textContent}</strong></div>
            <div>Asal Sekolah: <strong>${document.getElementById("alaSekolah").textContent}</strong></div>
            <div>Posisi: <strong>${document.getElementById("alaPosisi").textContent}</strong></div>
            <div>Status Dokumen: <strong style="color:#16a34a;">Tervalidasi · Anggota Resmi</strong></div>
          </div>
        `;
      }
      previewModal.classList.remove("hidden");
    });
  });

  document.querySelectorAll("[data-ala-download]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showToast(`Mengunduh ${btn.dataset.alaDownload}...`);
    });
  });

  previewClose.addEventListener("click", () => previewModal.classList.add("hidden"));
  previewModal.addEventListener("click", (e) => {
    if (e.target === previewModal) previewModal.classList.add("hidden");
  });
})();
