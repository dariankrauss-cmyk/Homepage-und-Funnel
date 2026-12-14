/**
 * Vorlagen nach Tätigkeit. Eine Vorlage schlägt Aufgaben, Monatsziele und
 * Dashboard-Kacheln vor. Übernommen wird nur, was du bestätigst, und alles
 * bleibt danach frei änderbar. Aufgaben gelten ab heute (neue Fassung),
 * vergangene Tage behalten ihre Bewertung.
 */
import type { Goal } from "./quotas";
import type { Task } from "./tasks";
import type { TileId } from "../dashboard/tiles";

export type TemplateId = "finanzberater" | "vertrieb" | "unternehmer" | "selbststaendig" | "creator" | "personal" | "individuell";

export interface Template {
  id: TemplateId;
  name: string;
  desc: string;
  tasks: Task[];
  goal: Goal;
  /** Kacheln in dieser Reihenfolge sichtbar, die übrigen ausgeblendet */
  tiles: TileId[];
  /** Kennzahlen, die im Mittelpunkt stehen (für die Beschreibung) */
  focus: string[];
}

const t = (id: string, name: string, o: Partial<Task> = {}): Task => ({
  id, name, kind: "check", target: 1, category: "business", area: "input", weight: 1, archived: false, ...o,
});
const count = (id: string, name: string, target: number, o: Partial<Task> = {}) => t(id, name, { kind: "count", target, weight: 2, ...o });

const ACQ_NAMES = { online: "Online-Akquise", offline: "Offline-Akquise", ttv: "TTV", calls: "Calls" } as const;
/** Akquise-Aufgaben in der angegebenen Reihenfolge; die Kennungen sind die Kanäle der Analyse. */
const ACQ = (o: Partial<Record<keyof typeof ACQ_NAMES, number>>) =>
  (Object.entries(o) as [keyof typeof ACQ_NAMES, number][]).map(([id, n]) => count(id, ACQ_NAMES[id], n));
const SPORT = t("sport", "Sport", { category: "gesundheit", area: "personal" });
const MORGEN = t("morgen", "Morgenroutine", { category: "routine", area: "personal" });
const ABSCHLUSS = t("abschluss", "Tagesabschluss & Reflexion", { category: "routine", area: "personal" });
const LERNEN = t("lernen", "Weiterbildung", { category: "entwicklung", area: "personal" });

// Reihenfolge je Vorlage so, dass die Standardgrößen volle Zeilen ergeben (lib/dashboard/tiles.ts).
const SALES_TILES: TileId[] = ["lage", "followups", "trend", "chain", "insights", "heatmap", "misc", "kpis", "briefing", "scores", "activity", "results", "forecast", "targets"];

export const TEMPLATES: Template[] = [
  {
    id: "finanzberater", name: "Finanzberater", desc: "Akquise über vier Kanäle, Termine, Mandanten und Vertriebspartner.",
    tasks: [...ACQ({ online: 10, offline: 5, ttv: 2, calls: 3 }), SPORT, MORGEN, ABSCHLUSS, LERNEN],
    goal: { appointments: 12, clients: 4, partners: 1, revenue: 8000 },
    tiles: SALES_TILES,
    focus: ["Terminierungsquote", "Mandanten", "Vertriebspartner"],
  },
  {
    id: "vertrieb", name: "Vertriebler", desc: "Viele Kontakte, klare Quoten: Calls und Termine im Mittelpunkt.",
    tasks: [...ACQ({ calls: 25, online: 10 }), t("crm", "CRM gepflegt", { category: "routine", area: "personal" }), SPORT, ABSCHLUSS],
    goal: { appointments: 20, clients: 6, partners: 0, revenue: 12000 },
    tiles: ["lage", "followups", "trend", "chain", "insights", "misc", "kpis", "activity", "results", "briefing", "scores", "forecast", "targets"],
    focus: ["Calls", "Termine", "Abschlussquote"],
  },
  {
    id: "unternehmer", name: "Unternehmer", desc: "Wenige, wichtige Hebel: Neukunden, Partner und die eigene Energie.",
    tasks: [...ACQ({ calls: 5, offline: 2 }), t("fokus", "Zwei Stunden Fokusarbeit", { weight: 2 }), t("team", "Team-Abstimmung"), SPORT, LERNEN],
    goal: { appointments: 8, clients: 3, partners: 2, revenue: 20000 },
    tiles: ["lage", "followups", "trend", "chain", "insights", "misc", "kpis", "briefing", "scores", "results", "forecast", "radar"],
    focus: ["Umsatz", "Performance-Score", "Partner"],
  },
  {
    id: "selbststaendig", name: "Selbstständige", desc: "Akquise und Umsetzung im Gleichgewicht, mit festen Routinen.",
    tasks: [...ACQ({ online: 5, calls: 3 }), t("kunden", "Kundenarbeit erledigt", { weight: 2 }), t("buchhaltung", "Buchhaltung", { category: "routine", area: "personal" }), SPORT, MORGEN],
    goal: { appointments: 6, clients: 3, partners: 0, revenue: 6000 },
    tiles: ["lage", "trend", "heatmap", "chain", "insights", "misc", "briefing", "scores", "kpis", "activity", "results", "today"],
    focus: ["Umsatz", "Disziplin-Index"],
  },
  {
    id: "creator", name: "Content Creator", desc: "Veröffentlichen, Reichweite, Kooperationen anfragen.",
    tasks: [
      count("online", "Kooperationen angefragt", 5), t("post", "Beitrag veröffentlicht", { weight: 2 }),
      t("idee", "Ideen gesammelt", { category: "entwicklung", area: "personal" }), t("community", "Community beantwortet"), SPORT,
    ],
    goal: { appointments: 4, clients: 2, partners: 0, revenue: 3000 },
    tiles: ["lage", "trend", "heatmap", "insights", "misc", "briefing", "scores", "kpis", "results", "today"],
    focus: ["Konsistenz-Index", "Kooperationen"],
  },
  {
    id: "personal", name: "Personal Performance", desc: "Gewohnheiten, Gesundheit und Entwicklung, ohne Vertriebszahlen.",
    tasks: [
      SPORT, MORGEN, ABSCHLUSS, LERNEN,
      t("lesen", "20 Minuten lesen", { category: "entwicklung", area: "personal" }),
      t("wasser", "Zwei Liter Wasser", { category: "gesundheit", area: "personal" }),
      t("schlaf", "Vor 23 Uhr im Bett", { category: "gesundheit", area: "personal" }),
    ],
    goal: { appointments: 0, clients: 0, partners: 0, revenue: 0 },
    tiles: ["lage", "heatmap", "trend", "insights", "misc", "kpis", "scores", "today", "radar", "achievements"],
    focus: ["Personal-Score", "Konsistenz-Index", "Erfolgsserie"],
  },
  {
    id: "individuell", name: "Individuelle Vorlage", desc: "Du startest mit deinen jetzigen Aufgaben und stellst alles selbst zusammen.",
    tasks: [],
    goal: { appointments: 0, clients: 0, partners: 0, revenue: 0 },
    tiles: [],
    focus: [],
  },
];

export const templateById = (id: TemplateId) => TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[TEMPLATES.length - 1];

/**
 * Aufgabenliste nach Übernahme einer Vorlage: Vorhandene Aufgaben mit
 * gleicher Kennung werden aktualisiert, neue angehängt, alle übrigen
 * archiviert (nicht gelöscht, ihr Verlauf bleibt). Mit Grenze: Nur so viele
 * aktive Aufgaben wie erlaubt, der Rest kommt archiviert dazu.
 */
export function applyTemplateTasks(current: readonly Task[], tpl: Template, limit: number | null): { tasks: Task[]; skipped: string[] } {
  if (!tpl.tasks.length) return { tasks: [...current], skipped: [] };
  const have = new Map(current.map((x) => [x.id, x]));
  const want = new Set(tpl.tasks.map((x) => x.id));
  const max = limit ?? Infinity;
  const skipped: string[] = [];
  const out: Task[] = tpl.tasks.map((w, i) => {
    const on = i < max;
    if (!on) skipped.push(w.name);
    return { ...(have.get(w.id) ?? {}), ...w, archived: !on };
  });
  for (const cur of current) if (!want.has(cur.id)) out.push({ ...cur, archived: true });
  return { tasks: out, skipped };
}
