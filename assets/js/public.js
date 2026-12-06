/**
 * Gardior FA — Backend Service: Beranda Publik & Inline Edit Admin (konten_akademi)
 */
import { supabase, getCurrentProfile } from "./supabase-client.js";

export const KATEGORI_KONTEN = [
  "HERO",
  "JADWAL_LOKASI",
  "SYARAT",
  "BIAYA_MASUK",
  "KONTAK_WA",
];

/**
 * Ambil seluruh konten beranda akademi yang dapat dibaca publik.
 * Mengembalikan object terindeks berdasarkan kategori agar mudah dirender.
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
