/**
 * Dashboard-Kacheln und Kennzahlen: Reihenfolge, Sichtbarkeit, Freischaltung.
 * Die Anordnung gehört zu den Einstellungen (lib/store/prefs.ts).
 */
import type { Feature } from "../plans/config";

export const TILES = {
  lage: { name: "Lagebild", desc: "Stand, Kurs, größtes Potenzial und die nächsten drei Schritte.", feature: "dashboard.basic", level: 1 },
  chain: { name: "Leistungskette", desc: "Kontaktversuche bis Umsatz: Werte, Quoten und wo Potenzial verloren geht.", feature: "dashboard.basic", level: 1 },
  insights: { name: "Erkenntnisse", desc: "Zielabweichungen, Engpässe, Stärken, Schwächen und Entwicklungen, als Beleg oder Vermutung gekennzeichnet.", feature: "dashboard.basic", level: 2, size: "wide" },
  followups: { name: "Wiedervorlagen", desc: "Fällige und überfällige Kontakte mit Schnellaktionen.", feature: "followups.basic", level: 2, size: "half" },
  trend: { name: "Performance-Entwicklung", desc: "Tagesleistung im Zeitraum als Linie.", feature: "dashboard.basic", level: 2, size: "wide" },
  heatmap: { name: "Disziplin", desc: "Jahresübersicht, ein Feld je Tag.", feature: "dashboard.basic", level: 2 },
  briefing: { name: "Tagesbriefing", desc: "Drei Prioritäten, fällige Wiedervorlagen, wichtige Kontakte.", feature: "insights.basic", level: 3 },
  kpis: { name: "Leistung", desc: "Tag, Woche, Monat, Erfolgsserie und Bestleistung.", feature: "dashboard.basic", level: 3 },
  scores: { name: "Scores", desc: "Performance-, Business- und Personal-Score, Disziplin und Konsistenz.", feature: "dashboard.advanced", level: 3 },
  activity: { name: "Aktivität", desc: "Kontaktversuche je Kanal im gewählten Zeitraum.", feature: "dashboard.basic", level: 3 },
  results: { name: "Ergebnisse", desc: "Termine, Mandanten, Partner, Umsatz und Follow-ups.", feature: "dashboard.basic", level: 3 },
  forecast: { name: "Zielprognose", desc: "Wann du deine Monatsziele beim jetzigen Tempo erreichst.", feature: "forecasting", level: 3 },
  records: { name: "Rekorde und Vergleiche", desc: "Persönliche Bestwerte, Woche und Monat im Vergleich, Trends.", feature: "dashboard.advanced", level: 3 },
  today: { name: "Tageszielerreichung", desc: "Ring mit Input, Personal und Output.", feature: "dashboard.basic", level: 3, size: "half" },
  targets: { name: "Soll-Ist im Zeitraum", desc: "Summe deiner Aktivitäten gegen die Tagesziele.", feature: "dashboard.basic", level: 3, size: "wide" },
  radar: { name: "Leistungsbereiche", desc: "Kategorien im Vergleich zum Vorzeitraum.", feature: "dashboard.basic", level: 3, size: "half" },
  achievements: { name: "Erfolge", desc: "Stufe, Wochen-Challenge und Meilensteine (wenn eingeschaltet).", feature: "dashboard.basic", level: 3 },
} as const satisfies Record<string, { name: string; desc: string; feature: Feature; level: TileLevel; size?: TileSize }>;

/**
 * Informationsebenen: 1 = in fünf Sekunden (Lage, Kennzahlen), 2 = in dreißig
 * Sekunden (Zusammenhänge, Empfehlungen), 3 = nur in der Expertenansicht
 * (alle Daten, Rechenwege, Detailkacheln).
 */
export type TileLevel = 1 | 2 | 3;
export const tileLevel = (id: TileId): TileLevel => TILES[id].level;
/** Sichtbar in der gewählten Ansicht: kompakt zeigt Ebene 1 und 2. */
export const shownInView = (id: TileId, expert: boolean): boolean => expert || tileLevel(id) < 3;

export type TileId = keyof typeof TILES;

/** Breite einer Kachel: voll, oder halb bzw. breit für ein Paar nebeneinander. */
export type TileSize = "full" | "half" | "wide";
export const tileSize = (id: TileId): TileSize => (TILES[id] as { size?: TileSize }).size ?? "full";

/**
 * Spalten je Kachel (von 12) in der gewählten Reihenfolge. Zwei benachbarte
 * Halb- oder Breitkacheln teilen sich eine Zeile (breit 7, halb 5, gleich 6);
 * steht eine allein, nimmt sie die volle Breite. So entstehen keine Lücken,
 * egal wie jemand die Kacheln anordnet.
 */
export function tileSpans(ids: TileId[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    const a = tileSize(ids[i]);
    const b = i + 1 < ids.length ? tileSize(ids[i + 1]) : "full";
    if (a !== "full" && b !== "full") {
      const first = a === b ? 6 : a === "wide" ? 7 : 5;
      out.push(first, 12 - first);
      i++;
    } else out.push(12);
  }
  return out;
}
export const TILE_IDS = Object.keys(TILES) as TileId[];

/** Standard: erst die Lage, dann Zusammenhänge, dann die Detailkacheln der Expertenansicht. */
export const DEFAULT_ORDER: TileId[] = [
  "lage", "chain", "insights", "followups", "trend", "heatmap",
  "briefing", "kpis", "scores", "activity", "results", "forecast", "today", "targets", "radar", "records", "achievements",
];

export interface TileState {
  id: TileId;
  hidden: boolean;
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
  clients: "Gewonnene Mandanten",
  partners: "Gewonnene Vertriebspartner",
  revenue: "Umsatz",
  followups: "Follow-ups",
} as const;
export type KpiId = keyof typeof KPIS;
export const KPI_IDS = Object.keys(KPIS) as KpiId[];

/**
 * Gespeicherte Anordnung bereinigen: unbekannte raus, fehlende an ihren Platz
 * aus der Standardreihenfolge (hinter die nächste vorhandene Kachel davor).
 * So erscheint eine neue Kachel wie das Lagebild auch bei bestehender
 * Anordnung oben, statt unter allen anderen.
 */
export function normalizeTiles(raw: unknown): TileState[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<TileId>();
  const out: TileState[] = [];
  for (const r of list) {
    const id = (r as { id?: unknown })?.id;
    if (typeof id !== "string" || !(id in TILES) || seen.has(id as TileId)) continue;
    seen.add(id as TileId);
    out.push({ id: id as TileId, hidden: Boolean((r as { hidden?: unknown }).hidden) });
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

/** Anordnung aus einer Vorlage: genannte Kacheln vorn und sichtbar, Rest ausgeblendet. */
export function tilesFromTemplate(order: readonly TileId[]): TileState[] {
  if (!order.length) return normalizeTiles([]);
  const rest = DEFAULT_ORDER.filter((id) => !order.includes(id));
  return [...order.map((id) => ({ id, hidden: false })), ...rest.map((id) => ({ id, hidden: true }))];
}
