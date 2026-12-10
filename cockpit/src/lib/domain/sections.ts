/**
 * Bereiche der Seiten Analyse und Ziele, die jede Person für sich ausblenden
 * kann. Gespeichert wird nur, was ausgeblendet ist (in den Einstellungen);
 * ein neuer Bereich erscheint deshalb von selbst. Ausblenden ändert weder
 * Daten noch Rechnungen, es zeigt nur weniger.
 */

export interface SectionDef {
  /** So heißt der Bereich in „ausblenden“, „einblenden“ und in der Liste. */
  name: string;
  /** Nur in der Expertenansicht zu sehen; dann steht auch sein Knopf zum Einblenden nur dort. */
  expert?: boolean;
}

/** Je Seite in der Reihenfolge, in der die Bereiche dort stehen. */
export const SECTIONS = {
  "analyse.kette": { name: "Leistungskette" },
  "analyse.termin": { name: "Terminierungsquote" },
  "analyse.rueckmeldung": { name: "Rückmeldequote" },
  "analyse.abschluss": { name: "Abschlussquote" },
  "analyse.mandant": { name: "Kontakte je Mandant" },
  "analyse.partner": { name: "Kontakte je Vertriebspartner" },
  "analyse.dauer": { name: "Erstkontakt bis Abschluss" },
  "analyse.ziel": { name: "Zielerreichungsquote" },
  "analyse.verlauf": { name: "Verlauf" },
  "analyse.sollist": { name: "Soll und Ist" },
  "analyse.profil": { name: "Leistungsprofil" },
  "analyse.umsatz": { name: "Umsatzentwicklung" },
  "analyse.drill": { name: "Drill-down", expert: true },
  "analyse.kanaele": { name: "Akquise-Kanäle im Vergleich" },
  "analyse.trichter": { name: "Vertriebstrichter" },
  "analyse.konversion": { name: "Konversion über alle Stufen" },
  "analyse.kanalerfolg": { name: "Kanal-Erfolg" },
  "analyse.jahr": { name: "Aktivität im Jahr", expert: true },
  "ziele.fortschritt": { name: "Fortschritt" },
  "ziele.prognose": { name: "Prognose" },
  "ziele.zielrechner": { name: "Zielrechner" },
  "ziele.reflexion": { name: "Reflexion" },
  "ziele.notizen": { name: "Tagesnotizen" },
  "ziele.rueckblicke": { name: "Frühere Rückblicke" },
  "ziele.monate": { name: "Monatstabelle", expert: true },
} as const satisfies Record<string, SectionDef>;

export type SectionKey = keyof typeof SECTIONS;
export type PageId = "analyse" | "ziele";

export const SECTION_KEYS = Object.keys(SECTIONS) as SectionKey[];

export const sectionDef = (key: SectionKey): SectionDef => SECTIONS[key];
export const pageOf = (key: SectionKey): PageId => key.slice(0, key.indexOf(".")) as PageId;
export const sectionsOf = (page: PageId): SectionKey[] => SECTION_KEYS.filter((k) => pageOf(k) === page);

/** Gespeicherte Auswahl bereinigen: nur bekannte Bereiche, ohne Doppelte, in der Reihenfolge der Seiten. */
export function normalizeHidden(raw: unknown): SectionKey[] {
  if (!Array.isArray(raw)) return [];
  return SECTION_KEYS.filter((k) => raw.includes(k));
}

/** Einen Bereich aus- oder einblenden; die Liste bleibt geordnet. */
export function withHidden(list: readonly SectionKey[], key: SectionKey, hidden: boolean): SectionKey[] {
  return SECTION_KEYS.filter((k) => (k === key ? hidden : list.includes(k)));
}

/** Mehrere Bereiche wieder einblenden („Alle einblenden“); alle anderen bleiben, wie sie sind. */
export const withShown = (list: readonly SectionKey[], keys: readonly SectionKey[]): SectionKey[] => list.filter((k) => !keys.includes(k));
