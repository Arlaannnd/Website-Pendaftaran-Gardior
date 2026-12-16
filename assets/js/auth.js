/**
 * Gardior FA — Backend Service & Page Binder: Autentikasi (Masuk, Daftar, Lupa Sandi, Keluar)
 */
import {
  supabase,
  isSupabaseConfigured,
  normalizeWhatsapp,
  getSession,
  getCurrentProfile,
} from "./supabase-client.js";
import { showToast, bindPasswordToggle, getFriendlyErrorMessage } from "./ui.js";

/**
 * Daftar akun calon anggota baru.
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
 * Perbarui kata sandi pengguna yang sedang login.
 */
export async function updatePassword(newPassword) {
  if (!newPassword || newPassword.length < 8) {
    throw new Error("Kata sandi baru minimal 8 karakter.");
  }
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return data;
}

export function getRootIndexPath() {
  return window.location.pathname.includes("/html/") ? "../index.html" : "index.html";
}

/**
 * Keluar dari sesi Supabase saat ini.
 */
export async function logoutAccount(redirectPath = getRootIndexPath()) {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  if (redirectPath) {
    window.location.replace(redirectPath);
  }
}

/**
 * Pasang handler klik logout untuk tombol yang cocok dengan selector.
 */
export function bindLogoutTriggers(selector = "[data-admin-logout]", redirectPath = getRootIndexPath()) {
  document.querySelectorAll(selector).forEach((btn) => {
    if (btn.dataset.logoutBound === "1") return;
    btn.dataset.logoutBound = "1";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        showToast("Berhasil keluar dari akun.");
        await logoutAccount(redirectPath);
      } catch (err) {
        btn.disabled = false;
        showToast(getFriendlyErrorMessage(err));
      }
    });
  });
}

function showInlineError(form, existingEl, msg) {
  let errEl = existingEl;
  if (!errEl) {
    errEl = document.createElement("p");
    errEl.className = "auth-error";
    errEl.setAttribute("role", "alert");
    form.insertBefore(errEl, form.querySelector('[type="submit"]'));
  }
  errEl.textContent = msg;
  errEl.classList.remove("hidden");
  return errEl;
}

async function redirectIfAlreadyLoggedIn() {
  if (!isSupabaseConfigured()) return;
  try {
    const session = await getSession();
    if (!session) return;
    const profile = await getCurrentProfile();
    if (profile?.role === "admin") {
      window.location.replace("admin-dashboard.html");
    } else {
      window.location.replace("dashboard.html");
    }
  } catch (_) {}
}

function initAuthPages() {
  const loginPageForm = document.getElementById("loginPageForm");
  const registerPageForm = document.getElementById("registerPageForm");

  if (!loginPageForm && !registerPageForm) return;

  redirectIfAlreadyLoggedIn();

  if (loginPageForm) {
    const authIdentifier = document.getElementById("authIdentifier");
    const authPassword = document.getElementById("authPassword");
    const togglePassword = document.getElementById("togglePassword");
    const eyeIcon = document.getElementById("eyeIcon");
    const submitBtn = document.getElementById("authSubmitBtn");
    let loginErrorEl = document.getElementById("loginErrorMsg");

    bindPasswordToggle(togglePassword, authPassword, eyeIcon);

    // Tambahkan link & modal Lupa Sandi secara dinamis jika belum ada di HTML
    if (!document.getElementById("forgotPasswordTrigger")) {
      const forgotWrap = document.createElement("div");
      forgotWrap.style.textAlign = "right";
      forgotWrap.style.marginTop = "-6px";
      forgotWrap.innerHTML = `<button type="button" class="link-btn" id="forgotPasswordTrigger" style="font-size:12.5px;">Lupa kata sandi?</button>`;
      loginPageForm.insertBefore(forgotWrap, submitBtn);

      const resetModal = document.createElement("div");
      resetModal.id = "forgotPasswordModal";
      resetModal.className = "modal-backdrop hidden";
      resetModal.innerHTML = `
        <div class="modal-card">
          <button type="button" class="modal-close" id="forgotModalClose" aria-label="Tutup">&times;</button>
          <div class="modal-header">
            <h2 class="modal-title">Reset Kata Sandi</h2>
            <p class="modal-subtitle">Masukkan email terdaftar untuk menerima tautan pengaturan ulang kata sandi.</p>
          </div>
          <form id="forgotPasswordForm" class="modal-form">
            <div class="form-group">
              <label for="forgotEmailInput">Email Aktif</label>
              <input type="email" id="forgotEmailInput" placeholder="nama@email.com" required />
            </div>
            <button type="submit" class="btn btn-primary btn-full">Kirim Tautan Reset</button>
          </form>
        </div>
      `;
      document.body.appendChild(resetModal);

      document.getElementById("forgotPasswordTrigger").addEventListener("click", () => {
        resetModal.classList.remove("hidden");
      });
      document.getElementById("forgotModalClose").addEventListener("click", () => {
        resetModal.classList.add("hidden");
      });
      resetModal.addEventListener("click", (e) => {
        if (e.target === resetModal) resetModal.classList.add("hidden");
      });
      document.getElementById("forgotPasswordForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const emailVal = document.getElementById("forgotEmailInput").value.trim();
        try {
          await sendPasswordReset(emailVal, `${window.location.origin}/html/edit-akun.html`);
          resetModal.classList.add("hidden");
          showToast("Tautan reset kata sandi telah dikirim ke email Anda.");
        } catch (err) {
          showToast(getFriendlyErrorMessage(err));
        }
      });
    }

    loginPageForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (loginErrorEl) loginErrorEl.classList.add("hidden");

      if (!isSupabaseConfigured()) {
        loginErrorEl = showInlineError(
          loginPageForm,
          loginErrorEl,
          "Konfigurasi Supabase belum diisi di assets/js/supabase-config.js."
        );
        return;
      }

      const defaultText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Memproses...";

      try {
        const { profile } = await loginWithIdentifier({
          identifier: authIdentifier.value,
          password: authPassword.value,
        });

        showToast("Berhasil masuk! Mengalihkan...");
        window.location.replace(
          profile?.role === "admin" ? "admin-dashboard.html" : "dashboard.html"
        );
      } catch (err) {
        loginErrorEl = showInlineError(loginPageForm, loginErrorEl, getFriendlyErrorMessage(err));
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = defaultText;
      }
    });
  }

  if (registerPageForm) {
    const regNama = document.getElementById("regNama");
    const regEmail = document.getElementById("regEmail");
    const regWhatsapp = document.getElementById("regWhatsapp");
    const regPassword = document.getElementById("regPassword");
    const regConfirmPassword = document.getElementById("regConfirmPassword");
    const regErrorMsg = document.getElementById("regErrorMsg");
    const submitBtn = registerPageForm.querySelector('[type="submit"]');

    document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      const targetInput = document.getElementById(btn.dataset.togglePassword);
      const svgEl = btn.querySelector("svg");
      bindPasswordToggle(btn, targetInput, svgEl);
    });

    registerPageForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      regErrorMsg.classList.add("hidden");

      if (!isSupabaseConfigured()) {
        regErrorMsg.textContent = "Konfigurasi Supabase belum diisi di assets/js/supabase-config.js.";
        regErrorMsg.classList.remove("hidden");
        return;
      }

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

      const defaultText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Mendaftarkan akun...";

      try {
        const res = await registerAccount({
          namaLengkap: regNama.value,
          email: regEmail.value,
          noWhatsapp: regWhatsapp.value,
          password: regPassword.value,
        });

        if (res.session) {
          showToast("Akun berhasil dibuat! Mengalihkan ke beranda anggota...");
          window.location.replace("dashboard.html");
        } else {
          showToast("Akun dibuat! Cek email untuk konfirmasi lalu silakan masuk.");
          setTimeout(() => window.location.replace("login.html"), 1600);
        }
      } catch (err) {
        regErrorMsg.textContent = getFriendlyErrorMessage(err);
        regErrorMsg.classList.remove("hidden");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = defaultText;
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", initAuthPages);
