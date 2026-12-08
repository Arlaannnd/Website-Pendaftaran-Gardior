      /**
       * Gardior FA — Backend Service & Page Binder: Portal Calon Anggota
       * (dashboard.html, profil.html, edit-akun.html, status-pendaftaran.html, notifikasi.html)
       */
      import {
        supabase,
        isSupabaseConfigured,
        getCurrentProfile,
        normalizeWhatsapp,
        getSignedBerkasUrl,
        requireAuth,
        STATUS_META,
      } from "./supabase-client.js";
      import { logoutAccount, updatePassword } from "./auth.js";
      import {
        showToast,
        bindPasswordToggle,
        escapeHtml,
        getInitials,
        formatDateIndo,
        calculateAgeYears,
        getFriendlyErrorMessage,
      } from "./ui.js";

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

      /* ==========================================================================
      * PAGE BINDERS
      * ========================================================================== */

      async function initMemberDashboard(authCtx) {
        if (!document.body.classList.contains("page-member")) return;

        const btnProfile = document.getElementById("btnProfile");
        const btnNotifications = document.getElementById("btnNotifications");
        const profilePopover = document.getElementById("profilePopover");
        const notifPopover = document.getElementById("notifPopover");
        const btnLogout = document.getElementById("btnLogout");
        const memberDisplayName = document.getElementById("memberDisplayName");
        const memberDisplayMeta = document.getElementById("memberDisplayMeta");
        const notifBody = document.getElementById("notifBody");

        const closePopovers = () => {
          profilePopover?.classList.add("hidden");
          notifPopover?.classList.add("hidden");
        };

        btnProfile?.addEventListener("click", (e) => {
          e.stopPropagation();
          const willOpen = profilePopover.classList.contains("hidden");
          closePopovers();
          if (willOpen) profilePopover.classList.remove("hidden");
        });

        btnNotifications?.addEventListener("click", (e) => {
          e.stopPropagation();
          const willOpen = notifPopover.classList.contains("hidden");
          closePopovers();
          if (willOpen) notifPopover.classList.remove("hidden");
        });

        document.addEventListener("click", (e) => {
          if (!e.target.closest(".nav-icon-wrap")) closePopovers();
        });

        btnLogout?.addEventListener("click", async () => {
          await logoutAccount("../index.html");
        });

        // Tambahkan tautan cepat Profil & Status di popover profil
        if (profilePopover && !profilePopover.querySelector('a[href="profil.html"]')) {
          const divider = profilePopover.querySelector(".popover-divider");
          if (divider) {
            divider.insertAdjacentHTML(
              "afterend",
              `
              <a href="profil.html" class="popover-item" style="display:block; text-decoration:none;">Profil Saya</a>
              <a href="status-pendaftaran.html" class="popover-item" style="display:block; text-decoration:none;">Status Pendaftaran</a>
              <a href="notifikasi.html" class="popover-item" style="display:block; text-decoration:none;">Semua Notifikasi</a>
              `
            );
          }
        }

        try {
          const portal = await getUserPortalData();
          const profile = portal?.profile || authCtx.profile;
          if (memberDisplayName && profile) {
            memberDisplayName.textContent = profile.nama_lengkap;
          }
          if (memberDisplayMeta && profile) {
            const posisi = portal?.pendaftaran?.posisi_bermain || "Calon Anggota";
            memberDisplayMeta.textContent = `${profile.email} • ${posisi}`;
          }

          const heroCta = document.querySelector(".hero-cta-wrap .btn-hero");
          if (portal?.pendaftaran && heroCta) {
            if (portal.pendaftaran.status === "DITOLAK") {
              heroCta.textContent = "Perbaiki Formulir & Berkas";
              heroCta.setAttribute("href", "formulir.html?mode=edit");
            } else {
              heroCta.textContent = "Lihat Status Pendaftaran";
              heroCta.setAttribute("href", "status-pendaftaran.html");
            }
          }

          const notifs = await fetchNotifikasi({ limit: 3 });
          if (notifBody && notifs.length > 0) {
            const latest = notifs[0];
            notifBody.innerHTML = `
              <strong>${escapeHtml(latest.judul)}</strong><br />
              <span>${escapeHtml(latest.isi)}</span>
              <div style="margin-top:8px;">
                <a href="notifikasi.html" style="color:var(--brand-blue);font-weight:700;text-decoration:none;">Lihat semua notifikasi &rarr;</a>
              </div>
            `;
          }
        } catch (err) {
          console.warn(err);
        }
      }

      async function initProfilPage(authCtx) {
        if (!document.body.classList.contains("page-profil")) return;

        const logoutBtn = document.getElementById("profilLogoutBtn");
        logoutBtn?.addEventListener("click", async () => {
          showToast("Berhasil keluar. Sampai jumpa!");
          await logoutAccount("../index.html");
        });

        try {
          const portal = await getUserPortalData();
          const profile = portal?.profile || authCtx.profile;
          const reg = portal?.pendaftaran;
          const anggota = portal?.anggota;

          const displayName = reg?.nama_lengkap || profile?.nama_lengkap || "Calon Anggota";
          document.getElementById("profilName").textContent = displayName;
          document.getElementById("profilAvatar").textContent = getInitials(displayName);

          const metaEl = document.querySelector(".profil-header-info .profil-meta");
          if (metaEl) {
            if (anggota) {
              metaEl.innerHTML = `${escapeHtml(anggota.nomor_anggota)} &middot; Kelompok ${escapeHtml(anggota.kelompok_usia)} &middot; <span class="profil-meta-blue">${escapeHtml(reg?.posisi_bermain || "-")}</span>`;
            } else if (reg) {
              const badge = STATUS_META[reg.status]?.label || reg.status;
              metaEl.innerHTML = `${escapeHtml(badge)} &middot; <span class="profil-meta-blue">${escapeHtml(reg.posisi_bermain)}</span>`;
            } else {
              metaEl.innerHTML = `${escapeHtml(profile.email)} &middot; <span class="profil-meta-blue">Belum mengisi formulir</span>`;
            }
          }

          const infoVals = document.querySelectorAll(".profil-info-grid .profil-info-val");
          const ortuVals = document.querySelectorAll(".profil-info-list .profil-info-val");

          if (reg) {
            const age = calculateAgeYears(reg.tanggal_lahir);
            if (infoVals[0]) infoVals[0].textContent = reg.jenis_kelamin;
            if (infoVals[1]) {
              infoVals[1].textContent = `${reg.tempat_lahir}, ${formatDateIndo(reg.tanggal_lahir)}${age !== null ? ` (${age} Tahun)` : ""}`;
            }
            if (infoVals[2]) infoVals[2].textContent = reg.asal_sekolah;
            if (infoVals[3]) infoVals[3].textContent = reg.posisi_bermain;
            if (infoVals[4]) infoVals[4].textContent = reg.alamat;

            if (ortuVals[0]) ortuVals[0].textContent = reg.nama_wali;
            const waliTag = document.querySelector(".profil-info-list .profil-tag-gray");
            if (waliTag) waliTag.textContent = String(reg.hubungan_wali || "WALI").toUpperCase();
            if (ortuVals[1]) ortuVals[1].textContent = reg.kontak_wali;
            if (ortuVals[2]) ortuVals[2].textContent = reg.email_wali || "-";

            // Render daftar berkas dengan Signed URL
            const fileListEl = document.querySelector(".profil-file-list");
            if (fileListEl) {
              const foto = portal.berkas.find((b) => b.jenis_berkas === "PAS_FOTO");
              const doc = portal.berkas.find((b) => b.jenis_berkas === "DOKUMEN_IDENTITAS");
              const statusTag =
                reg.status === "DITOLAK"
                  ? `<span class="profil-tag-gray" style="background:#fee2e2;color:#dc2626;">Perlu Revisi</span>`
                  : `<span class="profil-tag-green">${reg.status === "MENUNGGU_VERIFIKASI" ? "Terkirim" : "Tervalidasi"}</span>`;

              fileListEl.innerHTML = [
                { title: "Pas Foto Calon Siswa", row: foto, iconClass: "profil-file-icon-img" },
                { title: "Dokumen Identitas (KIA / Kartu Pelajar / Akta)", row: doc, iconClass: "profil-file-icon-doc" },
              ]
                .map(
                  (item) => `
                  <div class="profil-file-item">
                    <div class="profil-file-icon ${item.iconClass}">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                      </svg>
                    </div>
                    <div class="profil-file-body">
                      <p class="profil-file-name">${item.title}</p>
                      <p class="profil-file-sub">${item.row ? escapeHtml(item.row.storage_path.split("/").pop()) : "Belum diunggah"}</p>
                    </div>
                    <div class="profil-file-actions">
                      ${item.row ? statusTag : ""}
                      ${
                        item.row?.signedUrl
                          ? `<a href="${item.row.signedUrl}" target="_blank" rel="noopener" class="profil-eye-btn" title="Lihat berkas" aria-label="Lihat berkas">
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                            </a>`
                          : ""
                      }
                    </div>
                  </div>
                `
                )
                .join("");
            }
          } else {
            infoVals.forEach((el) => (el.textContent = "-"));
            ortuVals.forEach((el) => (el.textContent = "-"));
            const fileListEl = document.querySelector(".profil-file-list");
            if (fileListEl) {
              fileListEl.innerHTML = `<p style="font-size:13px;color:var(--text-secondary);">Anda belum mengisi formulir pendaftaran. <a href="formulir.html" style="color:var(--brand-blue);font-weight:700;">Isi formulir sekarang &rarr;</a></p>`;
            }
          }
        } catch (err) {
          showToast(getFriendlyErrorMessage(err));
        }
      }

      async function initEditAkunPage(authCtx) {
        const editForm = document.getElementById("editAkunForm");
        if (!editForm) return;

        const eaError = document.getElementById("eaError");
        const namaEl = document.getElementById("eaNama");
        const emailEl = document.getElementById("eaEmail");
        const waEl = document.getElementById("eaWa");
        const oldPassEl = document.getElementById("eaOldPass");
        const newPassEl = document.getElementById("eaNewPass");
        const confirmPassEl = document.getElementById("eaConfirmPass");
        const submitBtn = editForm.querySelector('[type="submit"]');

        const profile = authCtx.profile;
        if (profile) {
          if (namaEl) namaEl.value = profile.nama_lengkap || "";
          if (emailEl) {
            emailEl.value = profile.email || "";
            emailEl.readOnly = true;
            emailEl.title = "Email utama akun";
          }
          if (waEl) waEl.value = profile.no_whatsapp || "";
        }

        editForm.querySelectorAll(".input-icon-right").forEach((btn) => {
          const inp = document.getElementById(btn.dataset.target);
          const svgEl = btn.querySelector("svg");
          bindPasswordToggle(btn, inp, svgEl);
        });

        document.getElementById("eaBatalBtn")?.addEventListener("click", () => {
          window.location.href = "profil.html";
        });

        editForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          eaError.classList.add("hidden");

          const nama = namaEl.value.trim();
          const wa = waEl.value.trim();
          const oldPass = oldPassEl.value;
          const newPass = newPassEl.value;
          const confirmPass = confirmPassEl.value;

          if (!nama || !wa) {
            eaError.textContent = "Nama lengkap dan nomor WhatsApp wajib diisi.";
            eaError.classList.remove("hidden");
            return;
          }

          if (newPass) {
            if (newPass.length < 8) {
              eaError.textContent = "Kata sandi baru minimal 8 karakter.";
              eaError.classList.remove("hidden");
              return;
            }
            if (newPass !== confirmPass) {
              eaError.textContent = "Konfirmasi kata sandi tidak cocok dengan kata sandi baru.";
              eaError.classList.remove("hidden");
              return;
            }
            if (!oldPass) {
              eaError.textContent = "Masukkan kata sandi lama untuk mengganti kata sandi.";
              eaError.classList.remove("hidden");
              return;
            }
          }

          submitBtn.disabled = true;
          const defaultText = submitBtn.textContent;
          submitBtn.textContent = "Menyimpan...";

          try {
            await updateAccountProfile({ namaLengkap: nama, noWhatsapp: wa });

            if (newPass) {
              const { error: reauthErr } = await supabase.auth.signInWithPassword({
                email: profile.email,
                password: oldPass,
              });
              if (reauthErr) {
                throw new Error("Kata sandi lama tidak sesuai.");
              }
              await updatePassword(newPass);
            }

            showToast("Perubahan akun berhasil disimpan!");
            setTimeout(() => {
              window.location.href = "profil.html";
            }, 900);
          } catch (err) {
            eaError.textContent = getFriendlyErrorMessage(err);
            eaError.classList.remove("hidden");
          } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = defaultText;
          }
        });
      }

      async function initStatusPage() {
        if (!document.body.classList.contains("page-status")) return;

        document.getElementById("spProfileBtn")?.addEventListener("click", () => {
          window.location.href = "profil.html";
        });
        document.getElementById("spNotifBtn")?.addEventListener("click", () => {
          window.location.href = "notifikasi.html";
        });

        try {
          const data = await getStatusTrackerData();
          const nameEl = document.getElementById("spStudentName");
          const badgeEl = document.getElementById("spStatusBadge");
          const rejectionCard = document.querySelector(".sp-card-right");
          const timelineEl = document.querySelector(".sp-timeline");
          const nextTitleEl = document.querySelector(".sp-next-title");
          const nextSubEl = document.querySelector(".sp-next-sub");

          if (!data?.pendaftaran) {
            if (nameEl) nameEl.textContent = "Belum Mendaftar";
            if (badgeEl) badgeEl.innerHTML = `<span class="sp-badge-dot"></span> Belum Ada Formulir`;
            rejectionCard?.classList.add("hidden");
            if (nextTitleEl) nextTitleEl.textContent = "Lengkapi Formulir Pendaftaran";
            if (nextSubEl) {
              nextSubEl.innerHTML = `Anda belum mengirimkan formulir pendaftaran. <a href="formulir.html" style="color:var(--brand-blue);font-weight:700;">Isi formulir sekarang &rarr;</a>`;
            }
            return;
          }

          const reg = data.pendaftaran;
          if (nameEl) nameEl.textContent = reg.nama_lengkap;

          // Warna badge status sesuai spesifikasi
          const badgeToneMap = {
            MENUNGGU_VERIFIKASI: { bg: "#FEF3C7", color: "#B45309", dot: "#F59E0B" },
            DISETUJUI: { bg: "#E0F2FE", color: "#0369A1", dot: "#0EA5E9" },
            SUDAH_DIHUBUNGI: { bg: "#DBEAFE", color: "#1D4ED8", dot: "#2563EB" },
            SELESAI: { bg: "#DCFCE7", color: "#16A34A", dot: "#22C55E" },
            DITOLAK: { bg: "#FEE2E2", color: "#DC2626", dot: "#EF4444" },
          };
          const tone = badgeToneMap[reg.status] || badgeToneMap.MENUNGGU_VERIFIKASI;
          if (badgeEl) {
            badgeEl.style.backgroundColor = tone.bg;
            badgeEl.style.color = tone.color;
            badgeEl.innerHTML = `<span class="sp-badge-dot" style="background-color:${tone.dot};"></span> ${escapeHtml(data.statusMeta.label)}`;
          }

          // Render 4 tahapan stepper vertikal
          const steps = [
            { key: "MENUNGGU_VERIFIKASI", title: "Menunggu Verifikasi", desc: "Formulir terkirim dan diperiksa admin." },
            { key: "DISETUJUI", title: "Disetujui", desc: "Data valid. Notifikasi berhasil dikirim." },
            { key: "SUDAH_DIHUBUNGI", title: "Sudah Dihubungi", desc: "Admin menghubungi via WhatsApp." },
            { key: "SELESAI", title: "Selesai", desc: "Pembayaran dikonfirmasi, resmi jadi anggota." },
          ];
          const activeIdx = data.isRejected ? 0 : Math.max(0, data.currentStepIndex);

          if (timelineEl) {
            timelineEl.innerHTML = steps
              .map((step, i) => {
                const isLast = i === steps.length - 1;
                const isDone = !data.isRejected && (reg.status === "SELESAI" ? true : i < activeIdx);
                const isActive = !data.isRejected && reg.status !== "SELESAI" && i === activeIdx;

                const itemClass = isDone
                  ? "sp-tl-done"
                  : isActive
                    ? "sp-tl-active"
                    : "sp-tl-pending";
                const circleClass = isDone
                  ? "sp-tl-circle-done"
                  : isActive
                    ? "sp-tl-circle-active"
                    : "sp-tl-circle-pending";
                const circleContent = isDone
                  ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>`
                  : String(i + 1);

                return `
                  <div class="sp-tl-item ${itemClass} ${isLast ? "sp-tl-last" : ""}">
                    <div class="sp-tl-left">
                      <div class="sp-tl-circle ${circleClass}">${circleContent}</div>
                      ${isLast ? "" : `<div class="sp-tl-line"></div>`}
                    </div>
                    <div class="sp-tl-content">
                      <p class="sp-tl-title">${step.title}</p>
                      <p class="sp-tl-desc">${step.desc}</p>
                    </div>
                  </div>
                `;
              })
              .join("");
          }

          // Kotak langkah berikutnya
          const adminWaDisplay = data.kontakAdmin?.no_whatsapp_display || data.kontakAdmin?.no_whatsapp || "Admin Gardior FA";
          if (nextTitleEl && nextSubEl) {
            if (reg.status === "MENUNGGU_VERIFIKASI") {
              nextTitleEl.textContent = "Menunggu Verifikasi Admin";
              nextSubEl.textContent = "Berkas Anda sedang ditinjau. Anda akan mendapat notifikasi setelah diperiksa.";
            } else if (reg.status === "DISETUJUI") {
              nextTitleEl.textContent = "Berkas Disetujui — Tunggu Kontak Admin";
              nextSubEl.textContent = `Admin akan segera menghubungi via WhatsApp resmi (${adminWaDisplay}) untuk informasi pembayaran.`;
            } else if (reg.status === "SUDAH_DIHUBUNGI") {
              nextTitleEl.textContent = "Selesaikan Pembayaran Administrasi";
              nextSubEl.textContent = "Lakukan pembayaran sesuai arahan admin di WhatsApp agar keanggotaan Anda diaktifkan.";
            } else if (reg.status === "SELESAI") {
              nextTitleEl.textContent = "Resmi Menjadi Anggota Gardior FA";
              nextSubEl.textContent = data.anggota
                ? `Nomor Anggota: ${data.anggota.nomor_anggota} (${data.anggota.kelompok_usia}). Selamat berlatih!`
                : "Pembayaran telah dikonfirmasi. Selamat bergabung di Gardior FA!";
            } else if (reg.status === "DITOLAK") {
              nextTitleEl.textContent = "Perlu Perbaikan Data / Berkas";
              nextSubEl.textContent = "Baca alasan penolakan di panel sebelah dan kirim ulang perbaikan formulir.";
            }
          }

          // Panel penolakan hanya muncul saat status DITOLAK
          if (rejectionCard) {
            if (data.isRejected) {
              rejectionCard.classList.remove("hidden");
              const reasonEl = rejectionCard.querySelector(".sp-rejection-reason-text");
              const fixBtn = rejectionCard.querySelector(".sp-rejection-btn");
              if (reasonEl) {
                reasonEl.textContent = reg.alasan_penolakan || "Mohon periksa kembali data dan berkas Anda.";
              }
              if (fixBtn) {
                fixBtn.setAttribute("href", "formulir.html?mode=edit");
              }
            } else {
              rejectionCard.classList.add("hidden");
            }
          }
        } catch (err) {
          showToast(getFriendlyErrorMessage(err));
        }
      }

      async function initNotifikasiPage() {
        if (!document.body.classList.contains("page-notif")) return;

        document.getElementById("nProfileBtn")?.addEventListener("click", () => {
          window.location.href = "profil.html";
        });
        document.getElementById("nFormBtn")?.addEventListener("click", () => {
          window.location.href = "formulir.html";
        });

        const cardEl = document.querySelector(".notif-card");
        if (!cardEl) return;

        try {
          const items = await fetchNotifikasi();
          if (!items.length) {
            cardEl.innerHTML = `
              <p class="notif-count-label">0 Riwayat</p>
              <div style="padding: 20px 24px 28px; color: var(--text-secondary); font-size: 13.5px;">
                Belum ada notifikasi saat ini.
              </div>
            `;
            return;
          }

          const unreadCount = items.filter((i) => !i.is_read).length;
          cardEl.innerHTML =
            `<p class="notif-count-label">${items.length} Riwayat${unreadCount > 0 ? ` (${unreadCount} Belum Dibaca)` : ""}</p>` +
            items
              .map((item, idx) => {
                const unread = !item.is_read;
                return `
                  ${idx > 0 ? '<div class="notif-divider"></div>' : ""}
                  <div class="notif-item ${unread ? "notif-item-unread" : "notif-item-read"}"
                    data-notif-id="${item.id}" role="button" tabindex="0">
                    <div class="notif-item-left">
                      ${unread ? '<span class="notif-dot notif-dot-red"></span>' : ""}
                      <div class="notif-body">
                        <p class="notif-title ${unread ? "notif-title-unread" : ""}">${escapeHtml(item.judul)}</p>
                        <p class="notif-sub">
                          ${
                            unread
                              ? ""
                              : `<span class="notif-check-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg></span>`
                          }
                          ${escapeHtml(item.isi)} · ${formatDateIndo(item.created_at, true)}
                        </p>
                      </div>
                    </div>
                    ${unread ? '<span class="notif-badge-baru">BARU</span>' : '<span class="notif-read-label">dibaca</span>'}
                  </div>
                `;
              })
              .join("");

          cardEl.querySelectorAll(".notif-item").forEach((row) => {
            const handleOpen = async () => {
              const id = row.dataset.notifId;
              if (row.classList.contains("notif-item-unread")) {
                try {
                  await markNotifikasiRead(id);
                } catch (_) {}
              }
              window.location.href = "status-pendaftaran.html";
            };

            row.addEventListener("click", handleOpen);
            row.addEventListener("keydown", (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleOpen();
              }
            });
          });
        } catch (err) {
          showToast(getFriendlyErrorMessage(err));
        }
      }

      async function initUserPortalPages() {
        const isPortal =
          document.body.classList.contains("page-member") ||
          document.body.classList.contains("page-profil") ||
          document.body.classList.contains("page-edit-akun") ||
          document.body.classList.contains("page-status") ||
          document.body.classList.contains("page-notif");

        if (!isPortal) return;
        if (!isSupabaseConfigured()) {
          showToast("Konfigurasi Supabase belum diisi di assets/js/supabase-config.js.");
          return;
        }

        const authCtx = await requireAuth("login.html");
        if (!authCtx) return;

        await initMemberDashboard(authCtx);
        await initProfilPage(authCtx);
        await initEditAkunPage(authCtx);
        await initStatusPage();
        await initNotifikasiPage();
      }

      document.addEventListener("DOMContentLoaded", initUserPortalPages);
