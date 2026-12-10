/**
 * Konten und Server: alles, was der Browser wissen darf. Nur öffentliche
 * Werte (Projektadresse und anon-Schlüssel sind für den Browser gedacht).
 * Geheimnisse wie der Stripe-Schlüssel oder der service_role-Schlüssel
 * liegen ausschließlich im Worker (worker/, als Cloudflare-Secrets).
 */
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
/** Basis der Server-Schnittstelle; leer heißt gleiche Adresse (/api im Worker). */
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/$/, "");
/** Nur eine https-Adresse ohne Pfad-Ende; alles andere ergibt keinen Link. */
export function siteUrl(raw: string | undefined): string {
  const s = (raw ?? "").trim().replace(/\/+$/, "");
  return /^https:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(s) ? s : "";
}
/**
 * Adresse der Website mit den Funnels (Homepage, auf der gezählt wird), für den
 * Link zu /statistik/ auf der Seite „Website“. Optional; ohne sie steht nur der Pfad da.
 */
export const SITE_URL = siteUrl(process.env.NEXT_PUBLIC_SITE_URL);
/** Konten sind erst nutzbar, wenn Supabase eingetragen ist. */
export const ACCOUNTS_ENABLED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
