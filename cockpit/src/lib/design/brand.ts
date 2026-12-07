"use client";

/**
 * Eigenes Branding (PREMIUM): Firmenname und Logo. Liegt auf dem Gerät und in
 * der Sicherung. Ohne Freischaltung bleibt es gespeichert, wird aber nicht
 * angezeigt; nach einem Upgrade ist es sofort wieder da.
 */
import { createSetting } from "../store/setting";

export interface Brand {
  name: string;
  /** data:-URL eines Bilds (PNG, JPEG, WebP oder SVG), höchstens MAX_LOGO Zeichen. */
  logo: string | null;
}

export const BRAND_KEY = "cockpit-brand";
export const MAX_LOGO = 400_000;
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const LOGO_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

export const isLogo = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_LOGO && LOGO_RE.test(v);

export function normalizeBrand(raw: unknown): Brand {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  return { name, logo: isLogo(o.logo) ? o.logo : null };
}

export const EMPTY_BRAND: Brand = { name: "", logo: null };
export const brandSetting = createSetting<Brand>(BRAND_KEY, normalizeBrand, EMPTY_BRAND);
export const useBrand = brandSetting.use;

/** Liest eine Bilddatei als data:-URL. Wirft mit verständlicher Meldung. */
export function readLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!LOGO_TYPES.includes(file.type)) return reject(new Error("Bitte ein Bild als PNG, JPEG, WebP oder SVG wählen."));
    if (file.size > (MAX_LOGO * 3) / 4 - 100) return reject(new Error("Das Bild ist zu groß. Höchstens etwa 290 KB."));
    const r = new FileReader();
    r.onload = () => (isLogo(r.result) ? resolve(r.result) : reject(new Error("Das Bild ließ sich nicht lesen.")));
    r.onerror = () => reject(new Error("Das Bild ließ sich nicht lesen."));
    r.readAsDataURL(file);
  });
}
