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
/** Konten sind erst nutzbar, wenn Supabase eingetragen ist. */
export const ACCOUNTS_ENABLED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
