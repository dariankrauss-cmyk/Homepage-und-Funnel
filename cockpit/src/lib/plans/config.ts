/**
 * Tarife: die einzige Stelle, an der festgelegt ist, was welcher Tarif kann.
 *
 * Komponenten fragen nie nach dem Tarif selbst, sondern nur nach Funktionen
 * und Grenzen (siehe entitlements.ts). Ein neuer Tarif, ein anderer Preis
 * oder eine verschobene Funktion ist deshalb eine Änderung hier, sonst keine.
 * Dieselbe Datei nutzt der Server (worker/), damit Browser und Server immer
 * gleich rechnen. Die Grenzen stehen zusätzlich in der Datenbank
 * (supabase/migrations/0002_saas.sql); ein Test prüft, dass beide gleich sind.
 *
 * Preise in Cent. Eine Grenze null bedeutet: unbegrenzt.
 */

export const FEATURES = {
  // FREE
  "dashboard.basic": { name: "Dashboard", value: "Tagesleistung, Woche, Monat und Erfolgsserie auf einen Blick." },
  "planner.basic": { name: "Tagesplanung", value: "Aufgaben zählen und abhaken, jeden Tag in Sekunden." },
  "crm.basic": { name: "Namensliste", value: "Kontakte mit Status, Priorität und nächstem Schritt." },
  "followups.basic": { name: "Wiedervorlagen", value: "Fällige Kontakte erscheinen von selbst." },
  "data.export": { name: "Datenexport", value: "Alle deine Daten jederzeit als Datei." },
  // PLUS
  "dashboard.advanced": { name: "Erweitertes Dashboard", value: "Scores, Rekorde und Vergleiche zur Vorperiode." },
  "dashboard.customize": { name: "Dashboard anpassen", value: "Widgets wählen, anordnen, vergrößern und eigene Felder unter „Sonstiges“ anlegen." },
  "analytics.advanced": { name: "Erweiterte Analyse", value: "Umsatzentwicklung, Drill-down bis zum Tag, Kanalvergleich, Trichter und eigener Zeitraum." },
  "crm.kanban": { name: "Kanban-Ansicht", value: "Kontakte nach Status als Spalten, ideal für die Wochenplanung." },
  "crm.import": { name: "Kontakte importieren", value: "Telefonbuch oder Tabelle übernehmen statt abtippen." },
  "followups.advanced": { name: "Intelligente Wiedervorlagen", value: "Vorschläge für den nächsten Kontakt, nach Potenzial und Fälligkeit sortiert." },
  "reports.pdf": { name: "Berichte als PDF", value: "Wochen- und Monatsbericht zum Ausdrucken oder Weitergeben." },
  "insights.basic": { name: "Hinweise", value: "Tagesbriefing mit drei Prioritäten und erkannten Trends." },
  // Noch nicht gebaut (Abgleich, M3): auf der Tarifseite als „in Vorbereitung“ markiert, nie als enthalten.
  "cloud.sync": { name: "Geräteabgleich", value: "Dieselben Daten auf Handy und Rechner.", soon: true },
  // PREMIUM
  "analytics.premium": { name: "Premium-Analyse", value: "Jahres-Heatmaps, Kanal-Erfolg und Konversionsraten über alle Stufen." },
  "insights.advanced": { name: "Tiefe Analysen", value: "Stärken, Schwächen und Potenziale in Wochen- und Monatsberichten." },
  forecasting: { name: "Prognosen", value: "Wann du dein Ziel erreichst, wenn du so weitermachst." },
  "goal.simulator": { name: "Zielrechner", value: "Rechnet dein Umsatzziel in Kontakte, Gespräche und Termine pro Tag um." },
  "branding.custom": { name: "Eigenes Branding", value: "Dein Firmenname und Logo im Cockpit und in Berichten." },
  "themes.custom": { name: "Eigene Farbwelt", value: "Eigene Akzentfarben, abgestimmt auf deine Marke." },
  "reports.advanced": { name: "Erweiterte Berichte", value: "Berichte mit Prognose, Rekorden und Empfehlungen." },
  // TEAM (vorbereitet, noch nicht buchbar)
  "team.workspace": { name: "Team-Bereich", value: "Gemeinsame Ziele und Challenges für dein Team." },
  "team.analytics": { name: "Team-Analyse", value: "Leistung des Teams, mit Freigabe jedes Mitglieds." },
  "team.roles": { name: "Rollen und Rechte", value: "Wer was sehen und ändern darf." },
} as const satisfies Record<string, { name: string; value: string; soon?: boolean }>;

/** Funktion ist geplant, aber noch nicht nutzbar: wird angekündigt, nicht verkauft. */
export const isSoon = (f: Feature): boolean => "soon" in FEATURES[f] && FEATURES[f].soon === true;

export type Feature = keyof typeof FEATURES;
export const FEATURE_IDS = Object.keys(FEATURES) as Feature[];

export const RESOURCES = {
  tasks: { name: "Aufgaben", one: "Aufgabe", hint: "aktive Aufgaben in der Tagesplanung" },
  contacts: { name: "Kontakte", one: "Kontakt", hint: "Kontakte in der Namensliste" },
  historyDays: { name: "Tage Verlauf", one: "Tag Verlauf", hint: "Tage, die Auswertungen zurückreichen" },
  themes: { name: "Farbwelten", one: "Farbwelt", hint: "wählbare Farbwelten" },
} as const;

export type Resource = keyof typeof RESOURCES;
export const RESOURCE_IDS = Object.keys(RESOURCES) as Resource[];

export type PlanId = "free" | "plus" | "premium" | "team" | "enterprise";
export type Limits = Record<Resource, number | null>;

export interface PlanDef {
  id: PlanId;
  name: string;
  /** Reihenfolge für Upgrades: höher ist mehr. */
  rank: number;
  /** Erbt Funktionen und (fehlende) Grenzen von diesem Tarif. */
  inherits: PlanId | null;
  /** Cent pro Monat bzw. pro Jahr. */
  price: { monthly: number; yearly: number };
  limits: Partial<Limits>;
  features: Feature[];
  /** false: vorbereitet, aber noch nicht buchbar. */
  sellable: boolean;
  tagline: string;
}

export const PLANS: Record<PlanId, PlanDef> = {
  free: {
    id: "free", name: "FREE", rank: 0, inherits: null, sellable: true,
    price: { monthly: 0, yearly: 0 },
    limits: { tasks: 10, contacts: 30, historyDays: 30, themes: 2 },
    features: ["dashboard.basic", "dashboard.customize", "planner.basic", "crm.basic", "followups.basic", "data.export"],
    tagline: "Für den Einstieg: täglich planen, zählen und nachfassen.",
  },
  plus: {
    id: "plus", name: "PLUS", rank: 1, inherits: "free", sellable: true,
    price: { monthly: 1490, yearly: 14900 },
    limits: { tasks: 25, contacts: 500, historyDays: 365, themes: 9 },
    features: [
      "dashboard.advanced", "analytics.advanced", "crm.kanban", "crm.import",
      "followups.advanced", "reports.pdf", "insights.basic", "cloud.sync",
    ],
    tagline: "Für alle, die ihre Akquise messen und steuern.",
  },
  premium: {
    id: "premium", name: "PREMIUM", rank: 2, inherits: "plus", sellable: true,
    price: { monthly: 2990, yearly: 29900 },
    limits: { tasks: null, contacts: null, historyDays: null, themes: null },
    features: [
      "analytics.premium", "insights.advanced", "forecasting", "goal.simulator", "branding.custom",
      "themes.custom", "reports.advanced",
    ],
    tagline: "Für Profis: Prognosen, Zielrechner und eigenes Branding.",
  },
  team: {
    id: "team", name: "TEAM", rank: 3, inherits: "premium", sellable: false,
    price: { monthly: 0, yearly: 0 },
    limits: {},
    features: ["team.workspace", "team.analytics", "team.roles"],
    tagline: "In Vorbereitung: gemeinsame Ziele und Auswertungen fürs Team.",
  },
  enterprise: {
    id: "enterprise", name: "ENTERPRISE", rank: 4, inherits: "team", sellable: false,
    price: { monthly: 0, yearly: 0 },
    limits: {},
    features: [],
    tagline: "In Vorbereitung: für Vertriebsorganisationen mit eigenen Anforderungen.",
  },
};

export const PLAN_ORDER: PlanId[] = (Object.values(PLANS) as PlanDef[]).sort((a, b) => a.rank - b.rank).map((p) => p.id);
export const SELLABLE: PlanId[] = PLAN_ORDER.filter((id) => PLANS[id].sellable);
/** Auf der Tarifseite hervorgehoben, solange niemand gezielt nach einem Tarif fragt. */
export const RECOMMENDED_PLAN: PlanId = "plus";

/** Funktionen eines Tarifs inklusive aller geerbten. */
export function planFeatures(id: PlanId): Set<Feature> {
  const out = new Set<Feature>();
  for (let p: PlanDef | null = PLANS[id]; p; p = p.inherits ? PLANS[p.inherits] : null) {
    for (const f of p.features) out.add(f);
  }
  return out;
}

/** Grenzen eines Tarifs: eigene Werte, fehlende vom Eltern-Tarif. */
export function planLimits(id: PlanId): Limits {
  const chain: PlanDef[] = [];
  for (let p: PlanDef | null = PLANS[id]; p; p = p.inherits ? PLANS[p.inherits] : null) chain.push(p);
  const out = {} as Limits;
  for (const r of RESOURCE_IDS) {
    const own = chain.find((p) => r in p.limits);
    out[r] = own ? (own.limits[r] as number | null) : null;
  }
  return out;
}

/** Farbwelten, die ein Tarif mit begrenzter Auswahl zuerst bekommt. */
export const FREE_PALETTES = ["signature", "minimal"] as const;

/** "14,90 €" */
export const euros = (cents: number) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 });
