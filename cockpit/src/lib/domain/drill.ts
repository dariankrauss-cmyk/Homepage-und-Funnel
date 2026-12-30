/**
 * Drill-down: Eine Kennzahl im gewählten Zeitraum, aufgeteilt in Monate,
 * Wochen oder Tage, und jede Gruppe aufklappbar bis zum einzelnen Tag.
 * Künftige Tage zählen nicht. Reine Rechnung, ohne Darstellung.
 */
import { CHANNELS } from "./catalog";
import { closingName, type ClosingSetup } from "./closing";
import { fmtShort, isoWeek, MONTHS, parseDate, weekKey, type DateStr } from "./dates";
import { eur, num } from "./format";
import { appointmentTotal, countOf, heatLevel, isRest, outcomeOf, type Days, type Ledger } from "./performance";
import { tasksOn, targetOf } from "./tasks";

export type DrillMetric = "activity" | "appointments" | "clients" | "revenue";

export const DRILL_METRICS: Record<DrillMetric, { label: string; def: string }> = {
  activity: { label: "Kontaktversuche", def: "Summe der Zähler deiner Akquise-Kanäle (Online, Offline, TTV, Calls)." },
  appointments: { label: "Termine", def: "Vereinbarte Termine, je Kanal erfasst." },
  clients: { label: "Mandanten", def: "Abschlüsse im ersten Feld des Bereichs „Abschluss“ laut Tageseintrag." },
  revenue: { label: "Umsatz", def: "Umsatz laut Tageseintrag." },
};

/** Die Kennzahlen mit dem eigenen Namen des ersten Abschlussfelds. */
export function drillMetrics(c?: ClosingSetup): Record<DrillMetric, { label: string; def: string }> {
  return { ...DRILL_METRICS, clients: { ...DRILL_METRICS.clients, label: closingName(c, "clients") } };
}

export const fmtDrill = (metric: DrillMetric, v: number): string => (metric === "revenue" ? eur(v) : num(v));

export interface DrillPart {
  label: string;
  value: number;
}

export interface DrillDay {
  date: DateStr;
  value: number;
  /** Aufteilung nach Kanal, wo es eine gibt; nur Teile über 0 */
  parts: DrillPart[];
  rest: boolean;
}

export interface DrillGroup {
  key: string;
  label: string;
  value: number;
  days: DrillDay[];
}

export interface Drill {
  /** Wonach gruppiert ist */
  unit: "month" | "week" | "day";
  groups: DrillGroup[];
  total: number;
  /** Höchster Gruppenwert, für die Balkenlänge */
  max: number;
}

function dayOf(days: Days, d: DateStr, metric: DrillMetric): DrillDay {
  const rest = isRest(days, d);
  if (metric === "activity") {
    const parts = CHANNELS.map((c) => ({ label: c.name, value: countOf(days, d, c.id) }));
    return { date: d, value: parts.reduce((s, p) => s + p.value, 0), parts: parts.filter((p) => p.value > 0), rest };
  }
  const o = outcomeOf(days, d);
  if (metric === "appointments") {
    const parts = CHANNELS.map((c) => ({ label: c.name, value: o.appointments[c.id] }));
    return { date: d, value: appointmentTotal(o), parts: parts.filter((p) => p.value > 0), rest };
  }
  return { date: d, value: metric === "clients" ? o.clients : o.revenue, parts: [], rest };
}

/**
 * Teilt den Zeitraum auf: über 62 Tage nach Monaten, über 14 Tage nach
 * Kalenderwochen, sonst nach Tagen.
 */
export function drill(days: Days, dates: readonly DateStr[], metric: DrillMetric, today: DateStr): Drill {
  const past = dates.filter((d) => d <= today);
  const unit: Drill["unit"] = dates.length > 62 ? "month" : dates.length > 14 ? "week" : "day";
  const groups: DrillGroup[] = [];
  const byKey = new Map<string, DrillGroup>();
  for (const d of past) {
    const dt = parseDate(d);
    const key = unit === "month" ? d.slice(0, 7) : unit === "week" ? weekKey(d) : d;
    let g = byKey.get(key);
    if (!g) {
      const label = unit === "month"
        ? `${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`
        : unit === "week" ? `KW ${isoWeek(dt).w} · ab ${fmtShort(d)}` : fmtShort(d);
      g = { key, label, value: 0, days: [] };
      byKey.set(key, g);
      groups.push(g);
    }
    const day = dayOf(days, d, metric);
    g.days.push(day);
    g.value += day.value;
  }
  const total = groups.reduce((s, g) => s + g.value, 0);
  const max = groups.reduce((m, g) => Math.max(m, g.value), 0);
  return { unit, groups, total, max };
}

export interface ActivityHeat {
  value: number;
  /** Summe der Tagesziele deiner Kanal-Aufgaben an diesem Tag; 0 ohne solche Aufgaben */
  goal: number;
  level: 0 | 1 | 2 | 3 | 4 | 5;
}

const CHANNEL_IDS = new Set<string>(CHANNELS.map((c) => c.id));

/**
 * Kontaktversuche eines Tages gegen das Tagesziel der Kanal-Aufgaben, als
 * Farbstufe wie in der Disziplin-Heatmap: volle Farbe ab 100 % des Ziels.
 * Ohne Kanal-Aufgaben gibt es kein Ziel; dann zeigt eine mittlere Stufe nur,
 * dass etwas los war.
 */
export function activityHeat(L: Ledger, d: DateStr): ActivityHeat {
  const goal = tasksOn(L.versions, d).filter((t) => CHANNEL_IDS.has(t.id)).reduce((s, t) => s + targetOf(t), 0);
  const value = CHANNELS.reduce((s, c) => s + countOf(L.days, d, c.id), 0);
  const level = value <= 0 ? 0 : goal > 0 ? heatLevel(value / goal) : 3;
  return { value, goal, level };
}
