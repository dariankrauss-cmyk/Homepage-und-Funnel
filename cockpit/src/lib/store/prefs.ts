"use client";

/**
 * Einstellungen, die keine Messwerte sind: Dashboard-Anordnung, Vorlage,
 * Einrichtung, Erfolge, Tastatur, Annahmen im Zielrechner, ausgeblendete
 * Bereiche. Liegen auf dem Gerät und in der Sicherung.
 */
import { normalizeTiles, KPI_IDS, type KpiId, type TileState } from "../dashboard/tiles";
import { normalizeOverrides, type SimOverrides } from "../domain/intelligence";
import { normalizeColumns, type NplColumn } from "../domain/npl";
import { normalizeWidgets, suggestedWidgets, type WidgetState } from "../domain/profile";
import { normalizeHidden, withHidden, withShown, type SectionKey } from "../domain/sections";
import type { TemplateId } from "../domain/templates";
import { createSetting } from "./setting";

export interface Prefs {
  tiles: TileState[];
  hiddenKpis: KpiId[];
  template: TemplateId | null;
  /** Einrichtung abgeschlossen oder übersprungen */
  onboarded: boolean;
  /** Erfolge (Stufen, Challenge, Meilensteine) zeigen */
  achievements: boolean;
  /** Tastenkürzel aktiv */
  shortcuts: boolean;
  /** Eigene Annahmen im Zielrechner; fehlt eine, gilt der Vorschlag */
  sim: SimOverrides;
  /**
   * Ansicht: "compact" zeigt Kennzahlen, Erkenntnisse und Empfehlungen,
   * "expert" zusätzlich alle Tabellen, Rechenwege und Detailkacheln.
   */
  view: View;
  /** Gewählte Spalten der Namensliste (der Name steht immer vorn) */
  nplColumns: NplColumn[];
  /**
   * Bereiche des Profils (Seite Konto) in eigener Reihenfolge, ein- oder
   * ausgeblendet. null: noch nicht angepasst, es gilt der Vorschlag zur Tätigkeit.
   */
  profileWidgets: WidgetState[] | null;
  /** Ausgeblendete Bereiche der Seiten Analyse und Ziele (lib/domain/sections.ts) */
  hiddenSections: SectionKey[];
}

export type View = "compact" | "expert";

export const PREFS_KEY = "cockpit-prefs";
const TEMPLATE_IDS: TemplateId[] = ["finanzberater", "vertrieb", "unternehmer", "selbststaendig", "creator", "personal", "individuell"];

export function normalizePrefs(raw: unknown): Prefs {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    tiles: normalizeTiles(o.tiles),
    hiddenKpis: Array.isArray(o.hiddenKpis) ? KPI_IDS.filter((k) => (o.hiddenKpis as unknown[]).includes(k)) : [],
    template: TEMPLATE_IDS.includes(o.template as TemplateId) ? (o.template as TemplateId) : null,
    onboarded: o.onboarded === true,
    achievements: o.achievements !== false,
    shortcuts: o.shortcuts !== false,
    sim: normalizeOverrides(o.sim),
    view: o.view === "expert" ? "expert" : "compact",
    nplColumns: normalizeColumns(o.nplColumns),
    profileWidgets: normalizeWidgets(o.profileWidgets),
    hiddenSections: normalizeHidden(o.hiddenSections),
  };
}

export const DEFAULT_PREFS = normalizePrefs({});
export const prefs = createSetting<Prefs>(PREFS_KEY, normalizePrefs, DEFAULT_PREFS);
export const usePrefs = prefs.use;

/** true in der Expertenansicht. Die einzige Stelle, an der Komponenten die Ansicht abfragen. */
export const useExpert = (): boolean => prefs.use().view === "expert";

export function setView(view: View) {
  prefs.set((p) => ({ ...p, view }));
}

export const toggleView = () => setView(prefs.get().view === "expert" ? "compact" : "expert");

export function toggleNplColumn(col: NplColumn) {
  prefs.set((p) => ({ ...p, nplColumns: normalizeColumns(p.nplColumns.includes(col) ? p.nplColumns.filter((c) => c !== col) : [...p.nplColumns, col]) }));
}

/** Bereiche des Profils, wie sie gerade gelten: eigene Anordnung oder der Vorschlag zur Tätigkeit. */
export const profileWidgetsOf = (p: Prefs): WidgetState[] => p.profileWidgets ?? suggestedWidgets(p.template);

/** Ändert die Bereiche des Profils; ab der ersten Änderung gilt die eigene Anordnung. */
export function setProfileWidgets(fn: (list: WidgetState[]) => WidgetState[]) {
  prefs.set((p) => ({ ...p, profileWidgets: fn(profileWidgetsOf(p)) }));
}

/** Einen Bereich auf Analyse oder Ziele aus- oder einblenden. */
export function setSectionHidden(key: SectionKey, hidden: boolean) {
  prefs.set((p) => ({ ...p, hiddenSections: withHidden(p.hiddenSections, key, hidden) }));
}

/** Alle Bereiche einer Seite wieder einblenden. */
export function showSections(keys: readonly SectionKey[]) {
  prefs.set((p) => ({ ...p, hiddenSections: withShown(p.hiddenSections, keys) }));
}
