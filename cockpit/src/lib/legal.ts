/**
 * Rechtstexte: Impressum, Datenschutz, AGB, Widerruf und der Kündigungsweg
 * nach § 312k BGB. Sie liegen auf der Homepage; NEXT_PUBLIC_LEGAL_BASE ist
 * deren Adresse, etwa https://example.de. Ohne sie zeigt das Cockpit keine
 * Links (Entwicklung, Vorabversion). Ein Build mit Tarifen vom Server
 * scheitert dann an scripts/check-build.mjs: Ohne Rechtstexte kein Verkauf.
 */
export type LegalId = "impressum" | "datenschutz" | "agb" | "widerruf" | "kuendigen";

export interface LegalLink {
  id: LegalId;
  name: string;
  href: string;
}

const PAGES: { id: LegalId; name: string }[] = [
  { id: "impressum", name: "Impressum" },
  { id: "datenschutz", name: "Datenschutz" },
  { id: "agb", name: "AGB" },
  { id: "widerruf", name: "Widerruf" },
  // Wortlaut nach § 312k Abs. 2 BGB
  { id: "kuendigen", name: "Verträge hier kündigen" },
];

/** Nur eine https-Adresse ohne Pfad-Ende; alles andere ergibt keine Links. */
export function legalLinks(base: string | undefined): LegalLink[] {
  const b = (base ?? "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(b)) return [];
  return PAGES.map((p) => ({ ...p, href: `${b}/${p.id}` }));
}

export const LEGAL: LegalLink[] = legalLinks(process.env.NEXT_PUBLIC_LEGAL_BASE);
export const legalHref = (id: LegalId): string | null => LEGAL.find((l) => l.id === id)?.href ?? null;
