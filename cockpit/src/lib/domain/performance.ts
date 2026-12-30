/**
 * Performance-Rechnung. Übernommen aus dem Prototyp.
 *
 * Tagesperformance = gewichteter Erfüllungsgrad:
 *   Summe( Gewicht × min(Ist / Soll, 1) ) / Summe(Gewicht)
 * über die Aufgaben, die an diesem Tag galten.
 *
 * Zeiträume mitteln nur vergangene Arbeitstage. Ruhetage und künftige Tage
 * zählen nicht. Gibt es keinen einzigen solchen Tag, ist das Ergebnis null,
 * angezeigt als „–“, nie als 0 (Fehler 6 im Briefing).
 */
import type { ChannelId } from "./catalog";
import type { ClosingSetup } from "./closing";
import { addDays, type DateStr } from "./dates";
import { targetOf, tasksOn, type Task, type TaskVersion } from "./tasks";

export interface DayRecord {
  /** Zähler je Aufgaben-Kennung. */
  counts: Record<string, number>;
  note?: string;
  rest?: boolean;
  /** Rückmeldungen: Kontakte, die auf einen Versuch geantwortet haben. */
  responses?: number;
  /** Vereinbarte Termine je Akquisekanal. */
  appointments?: Partial<Record<ChannelId, number>>;
  /** Abschluss: erstes festes Feld, ab Werk „Mandanten“ (siehe closing.ts) */
  clients?: number;
  /** Abschluss: zweites festes Feld, ab Werk „Vertriebspartner“ */
  partners?: number;
  /** Abschluss: eigene Felder, Wert je Kennung */
  extra?: Record<string, number>;
  /** Umsatz in Euro */
  revenue?: number;
}

export type Days = Record<DateStr, DayRecord>;

export interface Ledger {
  versions: readonly TaskVersion[];
  days: Days;
  /** Namen der Abschlussfelder; fehlt es, gelten die Namen ab Werk. */
  closing?: ClosingSetup;
}

export type TaskFilter = (t: Task) => boolean;

export const countOf = (days: Days, date: DateStr, id: string): number => Math.max(0, Number(days[date]?.counts?.[id]) || 0);
export const isRest = (days: Days, date: DateStr): boolean => Boolean(days[date]?.rest);

export function dayPerf(L: Ledger, date: DateStr, filter?: TaskFilter): number | null {
  const list = tasksOn(L.versions, date).filter(filter ?? (() => true));
  if (!list.length) return null;
  let num = 0;
  let den = 0;
  for (const t of list) {
    num += t.weight * Math.min(countOf(L.days, date, t.id) / targetOf(t), 1);
    den += t.weight;
  }
  return den ? num / den : null;
}

/** Anzahl Aufgaben, deren Tagessoll erreicht ist. */
export function dayDone(L: Ledger, date: DateStr): number {
  return tasksOn(L.versions, date).filter((t) => countOf(L.days, date, t.id) >= targetOf(t)).length;
}

export const dayGoalCount = (L: Ledger, date: DateStr): number => tasksOn(L.versions, date).length;

/** Performance eines Tages für Anzeigen: null an Ruhetagen und in der Zukunft. */
const firstCache = new WeakMap<Days, DateStr | null>();

/** Erster Tag mit einem Eintrag, oder null, wenn es noch keinen gibt. */
export function firstDay(days: Days): DateStr | null {
  const hit = firstCache.get(days);
  if (hit !== undefined) return hit;
  let first: DateStr | null = null;
  for (const d of Object.keys(days)) if (first == null || d < first) first = d;
  firstCache.set(days, first);
  return first;
}

/**
 * Ab diesem Tag zählt die Performance. Tage vor dem ersten Eintrag haben
 * keine Daten und zählen nicht als 0 %. Heute zählt immer.
 */
export function countsFrom(days: Days, today: DateStr): DateStr {
  const f = firstDay(days);
  return f != null && f < today ? f : today;
}

export function shownDayPerf(L: Ledger, date: DateStr, today: DateStr): number | null {
  if (date > today || date < countsFrom(L.days, today) || isRest(L.days, date)) return null;
  return dayPerf(L, date);
}

export function perfOver(
  L: Ledger,
  dates: readonly DateStr[],
  today: DateStr,
  filter?: TaskFilter,
): { pct: number; days: number } | null {
  const from = countsFrom(L.days, today);
  let sum = 0;
  let n = 0;
  for (const d of dates) {
    if (d > today || d < from || isRest(L.days, d)) continue;
    const p = dayPerf(L, d, filter);
    if (p == null) continue;
    sum += p;
    n++;
  }
  return n ? { pct: sum / n, days: n } : null;
}

export interface ActivitySum extends Record<ChannelId, number> {
  total: number;
}

/** Kontaktversuche je Kanal: die Zähler der gleichnamigen Aufgaben. */
export function sumActivity(days: Days, dates: readonly DateStr[]): ActivitySum {
  const o: ActivitySum = { online: 0, offline: 0, ttv: 0, calls: 0, total: 0 };
  for (const d of dates) {
    o.online += countOf(days, d, "online");
    o.offline += countOf(days, d, "offline");
    o.ttv += countOf(days, d, "ttv");
    o.calls += countOf(days, d, "calls");
  }
  o.total = o.online + o.offline + o.ttv + o.calls;
  return o;
}

export interface DayOutcome {
  responses: number;
  appointments: Record<ChannelId, number>;
  clients: number;
  partners: number;
  /** Eigene Abschlussfelder, nur Werte über 0 */
  extra: Record<string, number>;
  revenue: number;
}

const pos = (v: unknown) => Math.max(0, Number(v) || 0);

export function outcomeOf(days: Days, date: DateStr): DayOutcome {
  const r = days[date];
  const a = r?.appointments ?? {};
  const extra: Record<string, number> = {};
  for (const [k, v] of Object.entries(r?.extra ?? {})) if (pos(v) > 0) extra[k] = pos(v);
  return {
    responses: pos(r?.responses),
    appointments: { online: pos(a.online), offline: pos(a.offline), ttv: pos(a.ttv), calls: pos(a.calls) },
    clients: pos(r?.clients),
    partners: pos(r?.partners),
    extra,
    revenue: pos(r?.revenue),
  };
}

export const appointmentTotal = (o: DayOutcome): number =>
  o.appointments.online + o.appointments.offline + o.appointments.ttv + o.appointments.calls;

export interface OutcomeSum {
  responses: number;
  appointments: number;
  clients: number;
  partners: number;
  /** Summen der eigenen Abschlussfelder je Kennung; fehlt eine, ist sie 0 */
  extra: Record<string, number>;
  revenue: number;
  byChannel: Record<ChannelId, number>;
}

export function sumOutcome(days: Days, dates: readonly DateStr[]): OutcomeSum {
  const o: OutcomeSum = {
    responses: 0, appointments: 0, clients: 0, partners: 0, extra: {}, revenue: 0, byChannel: { online: 0, offline: 0, ttv: 0, calls: 0 },
  };
  for (const d of dates) {
    const x = outcomeOf(days, d);
    o.responses += x.responses;
    o.appointments += appointmentTotal(x);
    o.clients += x.clients;
    o.partners += x.partners;
    o.revenue += x.revenue;
    for (const [k, v] of Object.entries(x.extra)) o.extra[k] = (o.extra[k] ?? 0) + v;
    for (const ch of Object.keys(o.byChannel) as ChannelId[]) o.byChannel[ch] += x.appointments[ch];
  }
  return o;
}

/**
 * Werden Rückmeldungen gezählt? Erst wenn an einem Tag welche eingetragen
 * sind. Bis dahin steht „nicht erfasst“ statt einer 0.
 */
export const tracksResponses = (days: Days): boolean => Object.values(days).some((d) => pos(d?.responses) > 0);

/** Ab diesem Erfüllungsgrad zählt ein Tag für die Erfolgsserie. */
export const STREAK_THRESHOLD = 0.8;

/**
 * Tage in Folge mit mindestens 80 %. Ruhetage überspringen, brechen aber nicht.
 * Ist heute noch nicht erreicht, zählt die Serie bis gestern.
 */
export function streak(L: Ledger, today: DateStr): number {
  const hit = (d: DateStr): boolean | null => {
    if (isRest(L.days, d)) return null;
    const p = dayPerf(L, d);
    return p != null && p >= STREAK_THRESHOLD;
  };
  const from = countsFrom(L.days, today);
  let n = 0;
  let d = today;
  if (hit(today) === false) d = addDays(today, -1);
  let guard = 0;
  while (d >= from && guard++ < 4000) {
    const h = hit(d);
    if (h === null) {
      d = addDays(d, -1);
      continue;
    }
    if (!h) break;
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Bester Tag bisher. Nur Tage mit Einträgen, keine Ruhetage, nichts aus der Zukunft. */
export function best(L: Ledger, today: DateStr): { date: DateStr; pct: number } | null {
  let b: { date: DateStr; pct: number } | null = null;
  for (const d of Object.keys(L.days)) {
    if (d > today || isRest(L.days, d)) continue;
    const p = dayPerf(L, d);
    if (p == null) continue;
    if (!b || p > b.pct) b = { date: d, pct: p };
  }
  return b;
}

/**
 * Stufe für die Jahres-Heatmap: 0 keine Daten oder 0 %, 1 unter 25 %,
 * 2 unter 50 %, 3 unter 80 %, 4 unter 100 %, 5 voll erreicht.
 */
export function heatLevel(p: number | null): 0 | 1 | 2 | 3 | 4 | 5 {
  if (p == null || p <= 0) return 0;
  if (p >= 1) return 5;
  if (p >= 0.8) return 4;
  if (p >= 0.5) return 3;
  if (p >= 0.25) return 2;
  return 1;
}
