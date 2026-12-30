/**
 * Analysezentrum: Verlaufsreihen mit Vorzeitraum, Soll-Ist je Aufgabe,
 * Leistungsprofil und Umsatzentwicklung. Soll-Ist und Leistungsprofil zeigt
 * auch das Dashboard. Reine Rechnung ohne Darstellung; jede Zahl bringt ihre
 * Grundlage mit, und wo nichts erfasst ist, steht null statt einer Null.
 */
import { CATEGORIES, CATEGORY_ORDER, CHANNELS, type CategoryId } from "./catalog";
import { closingName, type ClosingSetup } from "./closing";
import { daysInMonth, MON3, MONTHS, monthKey, parseDate, range, ymd, type DateStr } from "./dates";
import {
  appointmentTotal, countOf, countsFrom, firstDay, isRest, outcomeOf, perfOver, shownDayPerf, sumOutcome, tracksResponses,
  type Days, type Ledger,
} from "./performance";
import type { Goals } from "./quotas";
import { currentTaskList, targetOf, tasksOn } from "./tasks";

// ---------- Verlauf ----------

type FixedMetric = "activity" | "responses" | "appointments" | "clients" | "partners" | "revenue" | "performance";
/** Feste Kennzahlen und eigene Abschlussfelder ("extra:" und ihre Kennung). */
export type SeriesMetric = FixedMetric | `extra:${string}`;

/** Ab Werk; clients und partners tragen in seriesOptions die eigenen Namen. */
export const SERIES_METRICS: Record<FixedMetric, { label: string; def: string }> = {
  activity: { label: "Kontaktversuche", def: "Zähler deiner Akquise-Kanäle (Online, Offline, TTV, Calls), Summe je Tag." },
  responses: { label: "Rückmeldungen", def: "Rückmeldungen je Tag, wie du sie in der Tagesplanung zählst." },
  appointments: { label: "Termine", def: "Vereinbarte Termine je Tag, über alle Kanäle." },
  clients: { label: "Mandanten", def: "Abschlüsse im ersten Feld des Bereichs „Abschluss“, je Tag laut Tageseintrag." },
  partners: { label: "Vertriebspartner", def: "Abschlüsse im zweiten Feld des Bereichs „Abschluss“, je Tag laut Tageseintrag." },
  revenue: { label: "Umsatz", def: "Umsatz je Tag laut Tageseintrag." },
  performance: { label: "Tagesleistung", def: "Gewichteter Erfüllungsgrad deiner Tagesziele je Tag. Ruhetage haben keinen Wert." },
};

export interface SeriesOption {
  id: SeriesMetric;
  label: string;
  def: string;
  /** Felder aus dem Bereich „Abschluss“: Werte ohne Zählwort, der Name steht daneben */
  closing: boolean;
}

/**
 * Wählbare Kennzahlen für den Verlauf, mit den eigenen Namen der
 * Abschlussfelder und den eigenen Feldern. Rückmeldungen erst, wenn welche
 * gezählt sind: sonst stünde eine Linie bei 0, wo nur nicht gezählt wurde.
 */
export function seriesOptions(L: Ledger): SeriesOption[] {
  const fixed = (id: FixedMetric, closing = false): SeriesOption => ({ id, ...SERIES_METRICS[id], closing });
  const named = (id: "clients" | "partners"): SeriesOption => ({ ...fixed(id, true), label: closingName(L.closing, id) });
  return [
    fixed("activity"),
    ...(tracksResponses(L.days) ? [fixed("responses")] : []),
    fixed("appointments"),
    named("clients"),
    named("partners"),
    ...(L.closing?.extra ?? []).map((f): SeriesOption => ({
      id: `extra:${f.id}`, label: f.name, closing: true, def: `Dein eigenes Feld im Bereich „Abschluss“, je Tag laut Tageseintrag.`,
    })),
    fixed("revenue"),
    fixed("performance"),
  ];
}

/** Name und Rechnung einer Kennzahl; unbekannte (etwa ein entferntes eigenes Feld) fallen auf Termine zurück. */
export function seriesOption(L: Ledger, id: SeriesMetric): SeriesOption {
  const all = seriesOptions(L);
  return all.find((o) => o.id === id) ?? all.find((o) => o.id === "appointments")!;
}

/**
 * Wert einer Kennzahl an einem Tag. null heißt „keine Daten“: künftige Tage,
 * Tage vor deinem ersten Eintrag und bei der Tagesleistung Ruhetage. So zeigt
 * keine Linie eine Null, wo nichts erfasst wurde.
 */
export function metricOn(L: Ledger, d: DateStr, metric: SeriesMetric, today: DateStr): number | null {
  if (d > today || d < countsFrom(L.days, today)) return null;
  if (metric === "performance") return shownDayPerf(L, d, today);
  if (metric === "activity") return CHANNELS.reduce((s, c) => s + countOf(L.days, d, c.id), 0);
  const o = outcomeOf(L.days, d);
  if (metric.startsWith("extra:")) return o.extra[metric.slice(6)] ?? 0;
  if (metric === "appointments") return appointmentTotal(o);
  return o[metric as "responses" | "clients" | "partners" | "revenue"];
}

export interface SeriesPoint {
  date: DateStr;
  v: number | null;
  /** Tag an gleicher Stelle im Vorzeitraum, wenn er im sichtbaren Verlauf liegt */
  prevDate: DateStr | null;
  prev: number | null;
}

/**
 * Kennzahl je Tag im Zeitraum, daneben der Vorzeitraum Tag für Tag an gleicher
 * Stelle (der 3. Tag gegen den 3. Tag). Ausgerichtet wird vor der
 * Verlaufsgrenze des Tarifs, damit ein gekürzter Zeitraum nicht verrutscht;
 * Tage vor der Grenze fehlen. Ist der Vorzeitraum kürzer (Februar gegen
 * Januar), fehlt der Vergleich für die letzten Tage.
 */
export function seriesWithPrev(
  L: Ledger,
  all: readonly DateStr[],
  prevAll: readonly DateStr[],
  metric: SeriesMetric,
  today: DateStr,
  from: DateStr | null,
): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  all.forEach((d, i) => {
    if (from && d < from) return;
    const p = prevAll[i];
    const prevDate = p != null && (!from || p >= from) ? p : null;
    out.push({ date: d, v: metricOn(L, d, metric, today), prevDate, prev: prevDate ? metricOn(L, prevDate, metric, today) : null });
  });
  return out;
}

/**
 * Stand im Zeitraum gegen den Vorzeitraum auf gleichem Stand: Summe, bei der
 * Tagesleistung der Durchschnitt der Arbeitstage. null ohne einen Tag mit Daten.
 */
export function seriesTotals(
  L: Ledger,
  cur: readonly DateStr[],
  prev: readonly DateStr[],
  metric: SeriesMetric,
  today: DateStr,
): { cur: number | null; prev: number | null; kind: "sum" | "avg" } {
  if (metric === "performance") {
    return { cur: perfOver(L, cur, today)?.pct ?? null, prev: perfOver(L, prev, today)?.pct ?? null, kind: "avg" };
  }
  const sum = (dates: readonly DateStr[]) => {
    let s = 0;
    let n = 0;
    for (const d of dates) {
      const v = metricOn(L, d, metric, today);
      if (v == null) continue;
      s += v;
      n++;
    }
    return n ? s : null;
  };
  return { cur: sum(cur), prev: sum(prev), kind: "sum" };
}

// ---------- Soll und Ist ----------

export interface TargetRow {
  id: string;
  name: string;
  actual: number;
  target: number;
}

/**
 * Soll und Ist je Aufgabe im Zeitraum. Ist: Summe der Zähler bis heute. Soll:
 * Tagessoll der Fassung, die am jeweiligen Tag galt, über vergangene
 * Arbeitstage ab deinem ersten Eintrag. Ruhetage und Tage davor zählen nicht,
 * wie bei der Tagesleistung. Archivierte Aufgaben fehlen.
 */
export function targetRows(L: Ledger, dates: readonly DateStr[], today: DateStr): TargetRow[] {
  const from = countsFrom(L.days, today);
  return currentTaskList(L.versions, today)
    .filter((t) => !t.archived)
    .map((t) => {
      let actual = 0;
      let target = 0;
      for (const d of dates) {
        if (d > today) continue;
        actual += countOf(L.days, d, t.id);
        if (d < from || isRest(L.days, d)) continue;
        const then = tasksOn(L.versions, d).find((x) => x.id === t.id);
        if (then) target += targetOf(then);
      }
      return { id: t.id, name: t.name, actual, target };
    });
}

// ---------- Leistungsprofil ----------

type GoalKey = "appointments" | "clients" | "partners" | "revenue";
const GOAL_KEYS: GoalKey[] = ["appointments", "clients", "partners", "revenue"];

/**
 * Ergebnis gegen das anteilige Monatsziel. Jeder Tag im Zeitraum bringt den
 * Tagesanteil des Ziels seines Monats mit (Ziel ÷ Tage im Monat). Je Ziel
 * (Termine, die beiden festen Abschlussfelder, Umsatz): Ist ÷ anteiliges Soll,
 * höchstens 100 %, dann der Durchschnitt. null ohne Monatsziel im Zeitraum.
 * So misst eine Woche nicht gegen das ganze Monatsziel.
 */
export function outputPace(days: Days, dates: readonly DateStr[], goals: Goals): number | null {
  const want: Record<GoalKey, number> = { appointments: 0, clients: 0, partners: 0, revenue: 0 };
  for (const d of dates) {
    const p = parseDate(d);
    const g = goals[monthKey(p.getFullYear(), p.getMonth())];
    if (!g) continue;
    const dim = daysInMonth(p.getFullYear(), p.getMonth());
    for (const k of GOAL_KEYS) want[k] += Math.max(0, Number(g[k]) || 0) / dim;
  }
  const o = sumOutcome(days, dates);
  const parts = GOAL_KEYS.filter((k) => want[k] > 0).map((k) => Math.min(o[k] / want[k], 1));
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

export interface ProfileAxis {
  id: CategoryId | "output";
  label: string;
  cur: number | null;
  prev: number | null;
  /** Grundlage des aktuellen Werts in Worten */
  basis: string;
}

/** Rechenweg des Outputs, mit den eigenen Namen der Abschlussfelder. */
export const outputDef = (c?: ClosingSetup): string =>
  `Output: Ergebnis gegen das anteilige Monatsziel. Je gesetztem Ziel (Termine, ${closingName(c, "clients")}, ${closingName(c, "partners")}, Umsatz) Ist geteilt durch den Anteil des Monatsziels für die Tage im Zeitraum ab deinem ersten Eintrag, höchstens 100 %, dann gemittelt.`;

/**
 * Leistungsprofil: je Kategorie der Erfüllungsgrad ihrer Aufgaben (wie die
 * Tagesleistung, nur diese Aufgaben), dazu der Output gegen die Monatsziele.
 * Zeitraum und Vorzeitraum auf gleichem Stand. Der Output zählt wie die
 * Tagesleistung erst ab deinem ersten Eintrag: Ein Vorzeitraum davor hat
 * keinen Wert statt 0 %.
 */
export function profile(L: Ledger, cur: readonly DateStr[], prev: readonly DateStr[], today: DateStr, goals: Goals): ProfileAxis[] {
  const from = countsFrom(L.days, today);
  const counted = (dates: readonly DateStr[]) => dates.filter((d) => d >= from && d <= today);
  const axes: ProfileAxis[] = CATEGORY_ORDER.map((k) => {
    const only = (t: { category: CategoryId }) => t.category === k;
    const c = perfOver(L, cur, today, only);
    const p = perfOver(L, prev, today, only);
    return {
      id: k,
      label: CATEGORIES[k].name,
      cur: c?.pct ?? null,
      prev: p?.pct ?? null,
      basis: c ? `Durchschnitt über ${c.days} ${c.days === 1 ? "Arbeitstag" : "Arbeitstage"}` : "keine Aufgaben dieser Kategorie im Zeitraum",
    };
  });
  const out = outputPace(L.days, counted(cur), goals);
  axes.push({
    id: "output",
    label: "Output",
    cur: out,
    prev: outputPace(L.days, counted(prev), goals),
    basis: out == null ? "keine Monatsziele im Zeitraum" : "gegen das anteilige Monatsziel",
  });
  return axes;
}

// ---------- Umsatzentwicklung ----------

export interface RevenueMonth {
  key: string;
  /** Kurz für die Achse, etwa „Dez“ oder „Dez 25“ für ein anderes Jahr */
  short: string;
  /** Lang, etwa „Dezember 2026“ */
  label: string;
  /** null: in diesem Monat ist nichts sichtbar (vor dem ersten Eintrag oder der Verlaufsgrenze) */
  revenue: number | null;
  clients: number;
  /** Monatsziel Umsatz, wenn gesetzt */
  goal: number | null;
  /** Laufender Monat, gezählt bis heute */
  partial: boolean;
  /** Erster gezählter Tag, wenn der Monat angeschnitten ist */
  since: DateStr | null;
}

export interface RevenueTrend {
  months: RevenueMonth[];
  /** Seit Jahresbeginn gegen das Vorjahr bis zum gleichen Tag */
  ytd: {
    revenue: number;
    from: DateStr;
    to: DateStr;
    prev: number | null;
    prevFrom: DateStr;
    prevTo: DateStr;
    /** Warum es keinen Vorjahreswert gibt */
    prevMissing: string | null;
    /** Erster Eintrag, wenn er im Vorjahreszeitraum liegt: dann ist der Vorjahreswert unvollständig */
    prevSince: DateStr | null;
  };
  /** Summe der Umsatz-Monatsziele dieses Jahres */
  yearGoal: { goal: number; months: number } | null;
  /** Durchschnitt der vollen Monate mit Daten (ohne laufenden und angeschnittene Monate) */
  avgMonth: { v: number | null; months: number };
  /** Umsatz je Abschluss (erstes Abschlussfeld) über die gezeigten Monate */
  perClient: { v: number | null; revenue: number; clients: number };
  best: RevenueMonth | null;
}

function sumRange(days: Days, from: DateStr, to: DateStr): { revenue: number; clients: number } {
  let revenue = 0;
  let clients = 0;
  if (from > to) return { revenue, clients };
  for (const d of range(from, to)) {
    const o = outcomeOf(days, d);
    revenue += o.revenue;
    clients += o.clients;
  }
  return { revenue, clients };
}

/**
 * Umsatz je Monat über die letzten `count` Monate (mit dem laufenden), dazu
 * seit Jahresbeginn gegen das Vorjahr, Jahresziel aus den Monatszielen,
 * Monatsdurchschnitt, Umsatz je Abschluss und bester Monat. `from` ist die
 * Verlaufsgrenze des Tarifs (null: unbegrenzt).
 */
export function revenueTrend(L: Ledger, goals: Goals, today: DateStr, from: DateStr | null, count = 12): RevenueTrend {
  const t = parseDate(today);
  const ty = t.getFullYear();
  const first = firstDay(L.days);
  // Erster Tag mit Daten, den der Tarif zeigt.
  const start = first == null ? null : from && from > first ? from : first;

  const months: RevenueMonth[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const total = ty * 12 + t.getMonth() - i;
    const y = Math.floor(total / 12);
    const m = total - y * 12;
    const mFrom = ymd(y, m, 1);
    const mTo = ymd(y, m, daysInMonth(y, m));
    const end = mTo < today ? mTo : today;
    const begin = start && start > mFrom ? start : mFrom;
    const g = goals[monthKey(y, m)]?.revenue;
    const visible = start != null && begin <= end;
    const s = visible ? sumRange(L.days, begin, end) : { revenue: 0, clients: 0 };
    months.push({
      key: monthKey(y, m),
      short: y === ty ? MON3[m] : `${MON3[m]} ${String(y).slice(2)}`,
      label: `${MONTHS[m]} ${y}`,
      revenue: visible ? s.revenue : null,
      clients: s.clients,
      goal: g && g > 0 ? g : null,
      partial: mTo > today,
      since: visible && begin > mFrom ? begin : null,
    });
  }

  // Seit Jahresbeginn, und dasselbe Stück vom Vorjahr.
  const ytdFrom = ymd(ty, 0, 1);
  const ytdStart = from && from > ytdFrom ? from : ytdFrom;
  const ytd = sumRange(L.days, ytdStart, today).revenue;
  const prevFrom = ymd(ty - 1, 0, 1);
  const prevTo = ymd(ty - 1, t.getMonth(), Math.min(t.getDate(), daysInMonth(ty - 1, t.getMonth())));
  let prev: number | null = null;
  let prevMissing: string | null = null;
  if (from && from > prevFrom) prevMissing = "Das Vorjahr liegt vor dem Verlauf deines Tarifs.";
  else if (first == null || first > prevTo) prevMissing = "Im Vorjahr gibt es noch keine Einträge.";
  else prev = sumRange(L.days, prevFrom, prevTo).revenue;

  let goalSum = 0;
  let goalMonths = 0;
  for (let m = 0; m < 12; m++) {
    const g = goals[monthKey(ty, m)]?.revenue;
    if (g && g > 0) {
      goalSum += g;
      goalMonths++;
    }
  }

  const full = months.filter((x) => x.revenue != null && !x.partial && !x.since);
  const shown = months.filter((x) => x.revenue != null);
  const revenue = shown.reduce((a, x) => a + (x.revenue ?? 0), 0);
  const clients = shown.reduce((a, x) => a + x.clients, 0);
  let best: RevenueMonth | null = null;
  for (const x of shown) if ((x.revenue ?? 0) > 0 && (!best || (x.revenue ?? 0) >= (best.revenue ?? 0))) best = x;

  return {
    months,
    ytd: {
      revenue: ytd, from: ytdStart, to: today, prev, prevFrom, prevTo, prevMissing,
      prevSince: prev != null && first != null && first > prevFrom ? first : null,
    },
    yearGoal: goalMonths ? { goal: goalSum, months: goalMonths } : null,
    avgMonth: { v: full.length ? full.reduce((a, x) => a + (x.revenue ?? 0), 0) / full.length : null, months: full.length },
    perClient: { v: clients > 0 ? revenue / clients : null, revenue, clients },
    best,
  };
}
