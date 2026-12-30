/**
 * Dashboard-Widgets: Katalog, Größe, Reihenfolge, Sichtbarkeit, Freischaltung.
 * Die Anordnung gehört zu den Einstellungen (lib/store/prefs.ts); im
 * Bearbeitungsmodus wird jede Änderung sofort gespeichert.
 */
import { closingName, type ClosingSetup } from "../domain/closing";
import type { Feature } from "../plans/config";

/** Größe eines Widgets: klein und mittel zeigen das Wichtigste, groß die ganze Karte. */
export type WidgetSize = "s" | "m" | "l";
export const SIZES: readonly WidgetSize[] = ["s", "m", "l"];
export const SIZE_NAMES: Record<WidgetSize, string> = { s: "klein", m: "mittel", l: "groß" };

/** Symbole der Widgets (components/dashboard/icons.tsx). */
export type WidgetIcon =
  | "compass" | "trend" | "chain" | "bulb" | "calendar" | "spark" | "gauge" | "sun" | "target"
  | "pulse" | "trophy" | "ring" | "flag" | "medal" | "bars" | "radar" | "star";

export const TILES = {
  lage: { name: "Lagebild", desc: "Stand, Kurs, größtes Potenzial und die nächsten drei Schritte.", feature: "dashboard.basic", level: 1, size: "m", icon: "compass" },
  trend: { name: "Performance-Entwicklung", desc: "Tagesleistung im Zeitraum als Linie.", feature: "dashboard.basic", level: 2, size: "s", icon: "trend" },
  chain: { name: "Leistungskette", desc: "Kontaktversuche bis Umsatz: Werte, Quoten und wo Potenzial verloren geht.", feature: "dashboard.basic", level: 1, size: "l", icon: "chain" },
  insights: { name: "Erkenntnisse", desc: "Potenzial, Zielabweichungen, Stärken, Schwächen und Entwicklungen, als Beleg oder Vermutung gekennzeichnet.", feature: "dashboard.basic", level: 2, size: "m", icon: "bulb" },
  heatmap: { name: "Disziplin", desc: "Erfolgsserie und Jahresübersicht, ein Feld je Tag.", feature: "dashboard.basic", level: 2, size: "s", icon: "calendar" },
  misc: { name: "Sonstiges", desc: "Eigene Felder: Lebensbereiche, Notizen und Überschriften.", feature: "dashboard.basic", level: 2, size: "s", icon: "spark" },
  kpis: { name: "Leistung", desc: "Tag, Woche, Monat, Erfolgsserie und Bestleistung.", feature: "dashboard.basic", level: 3, size: "l", icon: "gauge" },
  briefing: { name: "Tagesbriefing", desc: "Drei Prioritäten, Stand von Tag und Woche, eine Empfehlung.", feature: "insights.basic", level: 3, size: "m", icon: "sun" },
  scores: { name: "Scores", desc: "Performance-, Business- und Personal-Score, Disziplin und Konsistenz.", feature: "dashboard.advanced", level: 3, size: "m", icon: "target" },
  activity: { name: "Aktivität", desc: "Kontaktversuche je Kanal im gewählten Zeitraum.", feature: "dashboard.basic", level: 3, size: "l", icon: "pulse" },
  results: { name: "Ergebnisse", desc: "Umsatz, Termine und deine Abschlüsse, mit deinen eigenen Begriffen.", feature: "dashboard.basic", level: 2, size: "s", icon: "trophy" },
  today: { name: "Tageszielerreichung", desc: "Ring mit Input, Personal und Output.", feature: "dashboard.basic", level: 3, size: "s", icon: "ring" },
  forecast: { name: "Zielprognose", desc: "Wann du deine Monatsziele beim jetzigen Tempo erreichst.", feature: "forecasting", level: 3, size: "m", icon: "flag" },
  records: { name: "Rekorde und Vergleiche", desc: "Persönliche Bestwerte, Woche und Monat im Vergleich, Trends.", feature: "dashboard.advanced", level: 3, size: "s", icon: "medal" },
  targets: { name: "Soll-Ist im Zeitraum", desc: "Summe deiner Aktivitäten gegen die Tagesziele.", feature: "dashboard.basic", level: 3, size: "m", icon: "bars" },
  radar: { name: "Leistungsbereiche", desc: "Kategorien im Vergleich zum Vorzeitraum.", feature: "dashboard.basic", level: 3, size: "s", icon: "radar" },
  achievements: { name: "Erfolge", desc: "Stufe, Wochen-Challenge und Meilensteine (wenn eingeschaltet).", feature: "dashboard.basic", level: 3, size: "s", icon: "star" },
} as const satisfies Record<string, { name: string; desc: string; feature: Feature; level: TileLevel; size: WidgetSize; icon: WidgetIcon }>;

/**
 * Informationsebenen: 1 = in fünf Sekunden (Lage, Kennzahlen), 2 = in dreißig
 * Sekunden (Zusammenhänge, Empfehlungen), 3 = nur in der Expertenansicht
 * (alle Daten, Rechenwege, Detailkacheln).
 */
export type TileLevel = 1 | 2 | 3;
export type TileId = keyof typeof TILES;
export const tileLevel = (id: TileId): TileLevel => TILES[id].level;
export const TILE_IDS = Object.keys(TILES) as TileId[];

export interface TileState {
  id: TileId;
  hidden: boolean;
  /** Selbst gewählte Größe; ohne Wahl gilt die Standardgröße des Widgets. */
  size?: WidgetSize;
  /** Selbst hinzugefügt: steht dann auch in der Kompaktansicht. */
  pinned?: boolean;
}

export const sizeOf = (t: TileState): WidgetSize => t.size ?? TILES[t.id].size;

/** In der gewählten Ansicht zu sehen: kompakt zeigt Ebene 1 und 2 und was jemand selbst hinzugefügt hat. */
export const inView = (t: TileState, expert: boolean): boolean => expert || tileLevel(t.id) < 3 || Boolean(t.pinned);

/**
 * Standard: oben die Lage mit Ergebnissen und Verlauf, dann die Kette,
 * dann Zusammenhänge; dahinter die Widgets der Expertenansicht. Mit den
 * Standardgrößen ergibt das in beiden Ansichten volle Zeilen.
 */
export const DEFAULT_ORDER: TileId[] = [
  "lage", "results", "trend", "chain", "insights", "heatmap", "misc",
  "kpis", "briefing", "scores", "activity", "today", "forecast", "records", "targets", "radar", "achievements",
];

/** Spalten des Rasters: vier am Rechner, zwei auf Tablet und Handy. */
export type GridCols = 4 | 2;
const UNITS: Record<GridCols, Record<WidgetSize, number>> = { 4: { s: 1, m: 2, l: 4 }, 2: { s: 1, m: 2, l: 2 } };

/**
 * Spalten je Widget in der gewählten Reihenfolge. Passt das nächste Widget
 * nicht mehr in die Zeile, füllt das letzte Widget der Zeile den Rest; das
 * letzte Widget überhaupt füllt seine Zeile ebenso. So bleibt keine Lücke,
 * und die Reihenfolge am Bildschirm ist die Reihenfolge für Tastatur und
 * Screenreader.
 */
export function widgetSpans(sizes: readonly WidgetSize[], cols: GridCols): number[] {
  const out: number[] = [];
  let used = 0;
  sizes.forEach((s, i) => {
    const w = UNITS[cols][s];
    if (used + w > cols) {
      out[i - 1] += cols - used;
      used = 0;
    }
    out.push(w);
    used = (used + w) % cols;
  });
  if (used > 0) out[out.length - 1] += cols - used;
  return out;
}

export const KPIS = {
  "perf-day": "Tagesperformance",
  "perf-week": "Woche",
  "perf-month": "Monat",
  streak: "Erfolgsserie",
  best: "Bestleistung",
  online: "Online-Akquise",
  offline: "Offline-Akquise",
  ttv: "TTV",
  calls: "Calls",
  appointments: "Vereinbarte Termine",
  clients: "Mandanten",
  partners: "Vertriebspartner",
  revenue: "Umsatz",
} as const;
export type KpiId = keyof typeof KPIS;
export const KPI_IDS = Object.keys(KPIS) as KpiId[];

/** Name einer Kennzahl, die beiden Abschlussfelder mit den eigenen Begriffen. */
export const kpiLabel = (id: KpiId, closing?: ClosingSetup): string =>
  id === "clients" || id === "partners" ? closingName(closing, id) : KPIS[id];

const isSize = (v: unknown): v is WidgetSize => v === "s" || v === "m" || v === "l";

/**
 * Gespeicherte Anordnung bereinigen: unbekannte raus, fehlende an ihren Platz
 * aus der Standardreihenfolge (hinter das nächste vorhandene Widget davor).
 * So erscheint ein neues Widget wie „Sonstiges“ auch bei bestehender
 * Anordnung an seinem Platz, statt unter allen anderen.
 */
export function normalizeTiles(raw: unknown): TileState[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<TileId>();
  const out: TileState[] = [];
  for (const r of list) {
    const o = (r ?? {}) as { id?: unknown; hidden?: unknown; size?: unknown; pinned?: unknown };
    const id = o.id;
    if (typeof id !== "string" || !(id in TILES) || seen.has(id as TileId)) continue;
    seen.add(id as TileId);
    const t: TileState = { id: id as TileId, hidden: Boolean(o.hidden) };
    if (isSize(o.size)) t.size = o.size;
    if (o.pinned === true) t.pinned = true;
    out.push(t);
  }
  DEFAULT_ORDER.forEach((id, i) => {
    if (seen.has(id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex((t) => t.id === DEFAULT_ORDER[j]);
      if (k >= 0) { at = k + 1; break; }
    }
    out.splice(at, 0, { id, hidden: false });
    seen.add(id);
  });
  return out;
}

export function moveTile(list: readonly TileState[], from: number, to: number): TileState[] {
  const out = [...list];
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

/** Setzt ein Widget direkt vor oder hinter ein anderes; die übrigen bleiben, wie sie sind. */
export function moveNextTo(list: readonly TileState[], id: TileId, target: TileId, after: boolean): TileState[] {
  if (id === target) return [...list];
  const item = list.find((t) => t.id === id);
  if (!item || !list.some((t) => t.id === target)) return [...list];
  const out = list.filter((t) => t.id !== id);
  const at = out.findIndex((t) => t.id === target) + (after ? 1 : 0);
  out.splice(at, 0, item);
  return out;
}

/** Eine Stufe größer (+1) oder kleiner (-1); an der Grenze bleibt es, wie es ist. */
export function resized(list: readonly TileState[], id: TileId, step: 1 | -1): TileState[] {
  return list.map((t) => {
    if (t.id !== id) return t;
    const i = SIZES.indexOf(sizeOf(t)) + step;
    return i < 0 || i >= SIZES.length ? t : { ...t, size: SIZES[i] };
  });
}

/** Entfernen: ausgeblendet, Größe und Platz bleiben für ein späteres Hinzufügen. */
export const removed = (list: readonly TileState[], id: TileId): TileState[] =>
  list.map((t) => (t.id === id ? { id: t.id, hidden: true, ...(t.size ? { size: t.size } : {}) } : t));

/**
 * Hinzufügen: sichtbar, auch in der Kompaktansicht, und hinter das zuletzt
 * sichtbare Widget gesetzt (ohne after: ans Ende).
 */
export function added(list: readonly TileState[], id: TileId, after: TileId | null): TileState[] {
  const on = list.map((t) => (t.id === id ? { ...t, hidden: false, pinned: true } : t));
  if (after) return moveNextTo(on, id, after, true);
  const i = on.findIndex((t) => t.id === id);
  return moveTile(on, i, on.length - 1);
}

/** Anordnung aus einer Vorlage: genannte Widgets vorn und sichtbar, Rest ausgeblendet. */
export function tilesFromTemplate(order: readonly TileId[]): TileState[] {
  if (!order.length) return normalizeTiles([]);
  const rest = DEFAULT_ORDER.filter((id) => !order.includes(id));
  return [...order.map((id) => ({ id, hidden: false })), ...rest.map((id) => ({ id, hidden: true }))];
}
