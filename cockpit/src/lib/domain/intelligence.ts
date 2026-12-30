/**
 * Performance-Intelligenz: Scores, Indizes, Rekorde, Vergleiche, Trends,
 * Prognosen. Alles reine Rechnung auf den eigenen Daten.
 *
 * Regeln:
 * - Jede Zahl nennt ihre Grundlage (Zeitraum, Anzahl Tage) und ihre Formel.
 * - Zu wenig Daten heißt null, angezeigt als „–“ mit Begründung, nie 0.
 * - Ruhetage, künftige Tage und Tage vor dem ersten Eintrag zählen nicht.
 */
import { CHANNELS, type ChannelId } from "./catalog";
import { addDays, daysBetween, daysInMonth, monthKey, parseDate, range, ymd, type DateStr } from "./dates";
import { eur, num, num1, pct, pct1 } from "./format";
import {
  countsFrom, dayPerf, isRest, outcomeOf, appointmentTotal, perfOver, STREAK_THRESHOLD, sumActivity, sumOutcome, tracksResponses,
  type Days, type Ledger,
} from "./performance";
import { comparableDates, monthDates, spanDates } from "./periods";
import { EMPTY_GOAL, outputPerf, type Goal, type Goals } from "./quotas";
import { BASE_DAYS, BASE_MIN, baseRates } from "./chain";
import { closingName, type ClosingSetup } from "./closing";

/** Rückblick für Scores und Indizes. */
export const SCORE_WINDOW = 28;
/** Mindestens so viele gezählte Tage, sonst kein Score. */
export const MIN_DAYS = 3;

export interface Part {
  label: string;
  /** 0 bis 1, null ohne Daten */
  value: number | null;
  /** Anteil am Gesamtscore */
  weight: number;
  def: string;
}

export interface Score {
  /** 0 bis 100, null bei zu wenig Daten */
  value: number | null;
  /** gezählte Tage */
  days: number;
  def: string;
  parts?: Part[];
  /** Warum kein Wert, wenn value null ist */
  why?: string;
}

/** Gezählte Tage im Fenster bis heute: vergangen, kein Ruhetag, ab erstem Eintrag. */
export function countedDays(L: Ledger, today: DateStr, window = SCORE_WINDOW): DateStr[] {
  const from = countsFrom(L.days, today);
  return range(addDays(today, -(window - 1)), today).filter((d) => d >= from && !isRest(L.days, d) && dayPerf(L, d) != null);
}

const round = (v: number | null) => (v == null ? null : Math.round(v * 100));
const tooFew = (n: number) => `Zu wenig Daten: ${n} von mindestens ${MIN_DAYS} Tagen in den letzten ${SCORE_WINDOW} Tagen.`;

export function businessScore(L: Ledger, goals: Goals, today: DateStr): Score {
  const days = countedDays(L, today);
  const input = perfOver(L, days, today, (t) => t.area === "input" || t.category === "business");
  const now = parseDate(today);
  const goal = goals[monthKey(now.getFullYear(), now.getMonth())];
  const month = monthDates(now.getFullYear(), now.getMonth()).filter((d) => d <= today);
  const output = outputPerf(L.days, month, goal);
  const parts: Part[] = [
    { label: "Aktivität", value: input?.pct ?? null, weight: output == null ? 1 : 0.5, def: "Erfüllung deiner Business-Aufgaben in den letzten 28 Tagen." },
  ];
  if (output != null) parts.push({ label: "Ergebnis", value: output, weight: 0.5, def: `Stand deiner Monatsziele (Termine, ${closingName(L.closing, "clients")}, ${closingName(L.closing, "partners")}, Umsatz), je Ziel höchstens 100 %.` });
  if (days.length < MIN_DAYS || input == null) return { value: null, days: days.length, def: "Business-Score", why: tooFew(days.length), parts };
  return {
    value: round(parts.reduce((s, p) => s + (p.value ?? 0) * p.weight, 0)),
    days: days.length,
    def: output == null
      ? "Erfüllung deiner Business-Aufgaben in den letzten 28 Tagen. Mit Monatszielen zählt auch das Ergebnis zur Hälfte."
      : "Je zur Hälfte: Erfüllung deiner Business-Aufgaben (28 Tage) und Stand deiner Monatsziele.",
    parts,
  };
}

export function personalScore(L: Ledger, today: DateStr): Score {
  const days = countedDays(L, today);
  const p = perfOver(L, days, today, (t) => t.area === "personal");
  if (days.length < MIN_DAYS) return { value: null, days: days.length, def: "Personal-Score", why: tooFew(days.length) };
  if (p == null) return { value: null, days: days.length, def: "Personal-Score", why: "Du hast keine persönlichen Aufgaben (Gesundheit, Routinen, Entwicklung)." };
  return { value: round(p.pct), days: days.length, def: "Erfüllung deiner persönlichen Aufgaben (Gesundheit, Routinen, Entwicklung) in den letzten 28 Tagen." };
}

/** Anteil der Tage mit mindestens 80 % Tagesziel. */
export function disciplineIndex(L: Ledger, today: DateStr): Score {
  const days = countedDays(L, today);
  if (days.length < MIN_DAYS) return { value: null, days: days.length, def: "Disziplin-Index", why: tooFew(days.length) };
  const hit = days.filter((d) => (dayPerf(L, d) ?? 0) >= STREAK_THRESHOLD).length;
  return {
    value: Math.round((hit / days.length) * 100),
    days: days.length,
    def: `Anteil der Tage mit mindestens 80 % Tagesziel: ${hit} von ${days.length} Tagen.`,
  };
}

/** Wie gleichmäßig die Tage sind: 100 minus doppelte Standardabweichung in Prozentpunkten. */
export function consistencyIndex(L: Ledger, today: DateStr): Score {
  const days = countedDays(L, today);
  if (days.length < 5) return { value: null, days: days.length, def: "Konsistenz-Index", why: `Zu wenig Daten: ${days.length} von mindestens 5 Tagen.` };
  const vals = days.map((d) => dayPerf(L, d) ?? 0);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
  return {
    value: Math.round(Math.max(0, 1 - 2 * sd) * 100),
    days: days.length,
    def: `100 heißt: jeder Tag gleich gut. Rechnung: 100 minus doppelte Schwankung (Standardabweichung ${Math.round(sd * 100)} Prozentpunkte) deiner Tagesleistung über ${days.length} Tage.`,
  };
}

export interface Scores {
  performance: Score;
  business: Score;
  personal: Score;
  discipline: Score;
  consistency: Score;
}

export const SCORE_WEIGHTS = { business: 0.4, personal: 0.25, discipline: 0.2, consistency: 0.15 } as const;

export function scores(L: Ledger, goals: Goals, today: DateStr): Scores {
  const business = businessScore(L, goals, today);
  const personal = personalScore(L, today);
  const discipline = disciplineIndex(L, today);
  const consistency = consistencyIndex(L, today);
  const parts: Part[] = [
    { label: "Business", value: business.value == null ? null : business.value / 100, weight: SCORE_WEIGHTS.business, def: business.def },
    { label: "Personal", value: personal.value == null ? null : personal.value / 100, weight: SCORE_WEIGHTS.personal, def: personal.def },
    { label: "Disziplin", value: discipline.value == null ? null : discipline.value / 100, weight: SCORE_WEIGHTS.discipline, def: discipline.def },
    { label: "Konsistenz", value: consistency.value == null ? null : consistency.value / 100, weight: SCORE_WEIGHTS.consistency, def: consistency.def },
  ];
  const have = parts.filter((p) => p.value != null);
  const w = have.reduce((s, p) => s + p.weight, 0);
  const days = Math.max(business.days, personal.days);
  const performance: Score = have.length && business.value != null
    ? {
      value: Math.round((have.reduce((s, p) => s + (p.value ?? 0) * p.weight, 0) / w) * 100),
      days,
      def: `Gewichtetes Mittel: Business ${SCORE_WEIGHTS.business * 100} %, Personal ${SCORE_WEIGHTS.personal * 100} %, Disziplin ${SCORE_WEIGHTS.discipline * 100} %, Konsistenz ${SCORE_WEIGHTS.consistency * 100} %.${have.length < parts.length ? " Fehlende Teile werden ausgelassen, die übrigen Gewichte entsprechend hochgerechnet." : ""}`,
      parts,
    }
    : { value: null, days, def: "Performance-Score", why: business.why ?? tooFew(days), parts };
  return { performance, business, personal, discipline, consistency };
}

// ---------- Rekorde ----------

export interface PersonalRecord {
  id: string;
  label: string;
  value: string;
  /** Wann aufgestellt, als Datum oder Zeitraum */
  when: string;
  date: DateStr;
}

const inputOf = (L: Ledger, d: DateStr) => sumActivity(L.days, [d]).total;

export function records(L: Ledger, today: DateStr): PersonalRecord[] {
  const from = countsFrom(L.days, today);
  const all = Object.keys(L.days).filter((d) => d <= today && d >= from).sort();
  const out: PersonalRecord[] = [];
  let bestDay: { d: DateStr; p: number } | null = null;
  let actDay: { d: DateStr; v: number } | null = null;
  const weeks = new Map<DateStr, { sum: number; n: number; appts: number }>();
  const months = new Map<string, { rev: number; clients: number; d: DateStr }>();
  for (const d of all) {
    const rest = isRest(L.days, d);
    const p = rest ? null : dayPerf(L, d);
    if (p != null && (!bestDay || p > bestDay.p)) bestDay = { d, p };
    const a = inputOf(L, d);
    if (a > 0 && (!actDay || a > actDay.v)) actDay = { d, v: a };
    const mo = mondayOf(d);
    const w = weeks.get(mo) ?? { sum: 0, n: 0, appts: 0 };
    if (p != null) {
      w.sum += p;
      w.n++;
    }
    w.appts += appointmentTotal(outcomeOf(L.days, d));
    weeks.set(mo, w);
    const mk = d.slice(0, 7);
    const m = months.get(mk) ?? { rev: 0, clients: 0, d };
    const o = outcomeOf(L.days, d);
    m.rev += o.revenue;
    m.clients += o.clients;
    months.set(mk, m);
  }
  if (bestDay) out.push({ id: "day", label: "Bester Tag", value: pct(bestDay.p), when: fmtDay(bestDay.d), date: bestDay.d });
  let bestWeek: { mo: DateStr; v: number } | null = null;
  let apptWeek: { mo: DateStr; v: number } | null = null;
  for (const [mo, w] of weeks) {
    if (w.n >= 3 && (!bestWeek || w.sum / w.n > bestWeek.v)) bestWeek = { mo, v: w.sum / w.n };
    if (w.appts > 0 && (!apptWeek || w.appts > apptWeek.v)) apptWeek = { mo, v: w.appts };
  }
  if (bestWeek) out.push({ id: "week", label: "Beste Woche", value: pct(bestWeek.v), when: weekLabel(bestWeek.mo), date: bestWeek.mo });
  if (actDay) out.push({ id: "activity", label: "Meiste Kontaktversuche an einem Tag", value: num(actDay.v), when: fmtDay(actDay.d), date: actDay.d });
  if (apptWeek) out.push({ id: "appts", label: "Meiste Termine in einer Woche", value: num(apptWeek.v), when: weekLabel(apptWeek.mo), date: apptWeek.mo });
  let revMonth: { k: string; v: number; d: DateStr } | null = null;
  for (const [k, m] of months) if (m.rev > 0 && (!revMonth || m.rev > revMonth.v)) revMonth = { k, v: m.rev, d: m.d };
  if (revMonth) out.push({ id: "revenue", label: "Höchster Monatsumsatz", value: eur(revMonth.v), when: monthLabel(revMonth.k), date: revMonth.d });
  const ls = longestStreak(L, today);
  if (ls.n >= 2) out.push({ id: "streak", label: "Längste Erfolgsserie", value: `${ls.n} Tage`, when: `bis ${fmtDay(ls.end)}`, date: ls.end });
  return out;
}

export function longestStreak(L: Ledger, today: DateStr): { n: number; end: DateStr } {
  const from = countsFrom(L.days, today);
  let bestN = 0;
  let bestEnd = today;
  let n = 0;
  for (const d of range(from, today)) {
    if (isRest(L.days, d)) continue;
    const p = dayPerf(L, d);
    if (p != null && p >= STREAK_THRESHOLD) {
      n++;
      if (n > bestN) {
        bestN = n;
        bestEnd = d;
      }
    } else if (d !== today) n = 0;
  }
  return { n: bestN, end: bestEnd };
}

// ---------- Vergleiche ----------

export interface Comparison {
  label: string;
  cur: number;
  prev: number;
  /** Veränderung als Anteil, null ohne Vergleichswert */
  change: number | null;
  format: "num" | "eur" | "pct";
}

export function compare(L: Ledger, span: "week" | "month", today: DateStr): { rows: Comparison[]; def: string } {
  const { cur, prev } = comparableDates(span, today);
  const ac = sumActivity(L.days, cur);
  const ap = sumActivity(L.days, prev);
  const oc = sumOutcome(L.days, cur);
  const op = sumOutcome(L.days, prev);
  const pc = perfOver(L, cur, today)?.pct ?? null;
  const pp = perfOver(L, prev, today)?.pct ?? null;
  const row = (label: string, c: number, p: number, format: Comparison["format"]): Comparison => ({
    label, cur: c, prev: p, change: p > 0 ? (c - p) / p : null, format,
  });
  const rows = [
    row("Tagesleistung im Schnitt", pc ?? 0, pp ?? 0, "pct"),
    row("Kontaktversuche", ac.total, ap.total, "num"),
    ...(tracksResponses(L.days) ? [row("Rückmeldungen", oc.responses, op.responses, "num")] : []),
    row("Termine", oc.appointments, op.appointments, "num"),
    row(closingName(L.closing, "clients"), oc.clients, op.clients, "num"),
    row(closingName(L.closing, "partners"), oc.partners, op.partners, "num"),
    ...(L.closing?.extra ?? []).map((f) => row(f.name, oc.extra[f.id] ?? 0, op.extra[f.id] ?? 0, "num")),
    row("Umsatz", oc.revenue, op.revenue, "eur"),
  ];
  if (pc == null || pp == null) rows[0] = { ...rows[0], change: null };
  return {
    rows,
    def: span === "week"
      ? `Diese Woche bis heute (${cur.length} Tage) gegen die Vorwoche bis zum gleichen Wochentag.`
      : `Dieser Monat bis heute (${cur.length} Tage) gegen den Vormonat bis zum gleichen Tag.`,
  };
}

// ---------- Trends ----------

export interface TrendAlert {
  id: string;
  text: string;
  /** Rückgang als Anteil, z. B. 0.35 */
  drop: number;
}

/**
 * Negative Trends: die letzten 14 Tage gegen die 14 davor. Gemeldet wird erst
 * ab 20 % Rückgang und einer Grundlage, die Zufall unwahrscheinlich macht.
 */
export function negativeTrends(L: Ledger, today: DateStr): TrendAlert[] {
  const recent = range(addDays(today, -13), today);
  const before = range(addDays(today, -27), addDays(today, -14));
  const from = countsFrom(L.days, today);
  if (before[0] < from && before[before.length - 1] < from) return [];
  const out: TrendAlert[] = [];
  const a1 = sumActivity(L.days, recent);
  const a0 = sumActivity(L.days, before);
  for (const ch of CHANNELS) {
    const now = a1[ch.id];
    const was = a0[ch.id];
    if (was >= 10 && now < was * 0.8) {
      out.push({ id: `act-${ch.id}`, drop: 1 - now / was, text: `${ch.name}: ${num(now)} Kontaktversuche in den letzten 14 Tagen, davor ${num(was)} (${pct(1 - now / was)} weniger).` });
    }
  }
  const o1 = sumOutcome(L.days, recent).appointments;
  const o0 = sumOutcome(L.days, before).appointments;
  if (o0 >= 3 && o1 < o0 * 0.8) out.push({ id: "appts", drop: 1 - o1 / o0, text: `Termine: ${num(o1)} in den letzten 14 Tagen, davor ${num(o0)}.` });
  const p1 = perfOver(L, recent, today);
  const p0 = perfOver(L, before, today);
  if (p1 && p0 && p0.days >= 5 && p1.days >= 5 && p0.pct - p1.pct >= 0.1) {
    out.push({ id: "perf", drop: (p0.pct - p1.pct) / Math.max(p0.pct, 0.01), text: `Tagesleistung: im Schnitt ${pct(p1.pct)} in den letzten 14 Tagen, davor ${pct(p0.pct)}.` });
  }
  return out.sort((x, y) => y.drop - x.drop);
}

// ---------- Erfolgreichste Aktivitäten ----------

export interface ChannelSuccess {
  id: ChannelId;
  name: string;
  activity: number;
  appointments: number;
  /** Termine je 100 Kontaktversuche, null bei zu wenig Daten */
  per100: number | null;
}

/** Kanäle nach Terminen je 100 Kontaktversuchen, letzte 90 Tage, ab 10 Versuchen. */
export function channelSuccess(L: Ledger, today: DateStr, window = 90): ChannelSuccess[] {
  const dates = range(addDays(today, -(window - 1)), today);
  const a = sumActivity(L.days, dates);
  const o = sumOutcome(L.days, dates);
  return CHANNELS.map((c) => ({
    id: c.id, name: c.name, activity: a[c.id], appointments: o.byChannel[c.id],
    per100: a[c.id] >= 10 ? (o.byChannel[c.id] / a[c.id]) * 100 : null,
  })).sort((x, y) => (y.per100 ?? -1) - (x.per100 ?? -1));
}

// ---------- Prognose ----------

export type GoalKey = keyof Goal;
/** Ab Werk; goalLabel nennt die eigenen Begriffe der Abschlussfelder. */
export const GOAL_LABELS: Record<GoalKey, string> = {
  appointments: "Termine", clients: "Mandanten", partners: "Vertriebspartner", revenue: "Umsatz",
};
export const goalLabel = (k: GoalKey, c?: ClosingSetup): string =>
  k === "clients" || k === "partners" ? closingName(c, k) : GOAL_LABELS[k];

export interface Forecast {
  key: GoalKey;
  label: string;
  goal: number;
  actual: number;
  /** Hochrechnung aufs Monatsende */
  projected: number;
  /** Nötig je verbleibendem Tag, um das Ziel zu erreichen */
  perDayNeeded: number;
  onTrack: boolean;
  /** Voraussichtlicher Tag der Zielerreichung im Monat, oder null */
  reachDate: DateStr | null;
  def: string;
}

/**
 * Tempo pro Tag als Text: Umsatz in vollen Euro, Stückzahlen mit einer Stelle.
 * `up` rundet auf, wo ein Bedarf genannt wird; 0,16 Abschlüsse wären sonst „0“.
 */
export function fmtPerDay(key: GoalKey, v: number, up = false): string {
  if (key === "revenue") return eur(up ? Math.ceil(v) : v);
  return num1(up ? Math.ceil(v * 10 - 1e-9) / 10 : v);
}

/** Hochrechnung der Monatsziele aus dem bisherigen Tempo. */
export function forecastMonth(L: Ledger, goals: Goals, today: DateStr): Forecast[] {
  const now = parseDate(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  const goal = goals[monthKey(y, m)] ?? EMPTY_GOAL;
  const dim = daysInMonth(y, m);
  const elapsed = now.getDate();
  const left = dim - elapsed;
  const so = sumOutcome(L.days, monthDates(y, m).filter((d) => d <= today));
  const actual: Record<GoalKey, number> = { appointments: so.appointments, clients: so.clients, partners: so.partners, revenue: so.revenue };
  return (Object.keys(GOAL_LABELS) as GoalKey[]).filter((k) => goal[k] > 0).map((k) => {
    const rate = actual[k] / elapsed;
    const projected = rate * dim;
    const missing = Math.max(0, goal[k] - actual[k]);
    let reachDate: DateStr | null = null;
    if (actual[k] >= goal[k]) reachDate = today;
    else if (rate > 0) {
      const day = Math.ceil(goal[k] / rate);
      if (day <= dim) reachDate = ymd(y, m, day);
    }
    const fmt = k === "revenue" ? eur : num;
    return {
      key: k, label: goalLabel(k, L.closing), goal: goal[k], actual: actual[k], projected,
      perDayNeeded: left > 0 ? missing / left : missing,
      onTrack: projected >= goal[k] || actual[k] >= goal[k],
      reachDate,
      def: `Bisher ${fmt(actual[k])} in ${elapsed} Tagen, also ${fmtPerDay(k, rate)} pro Tag. Hochgerechnet auf ${dim} Tage: ${fmt(Math.round(projected))}.`,
    };
  });
}

// ---------- Zielrechner ----------

export interface Assumption {
  /** Wert, der gerechnet wird */
  value: number;
  /** "data": aus deinen Daten, "manual": von dir eingegeben, "default": Startwert ohne Daten */
  source: "data" | "manual" | "default";
  /** Grundlage, z. B. "12 Termine aus 180 Kontaktversuchen" */
  basis: string;
}

/**
 * Eingaben des Zielrechners. Die Kette ist dieselbe wie in der Leistungskette:
 * Kontaktversuche → Rückmeldungen → Termine → Abschlüsse → Umsatz. Sind
 * Rückmeldungen nicht erfasst, geht die Rechnung direkt von den Terminen zu
 * den Kontaktversuchen (viaResponses false).
 */
export interface SimInput {
  /** Monatsumsatz-Ziel in Euro */
  revenue: number;
  /** Arbeitstage im Monat */
  workdays: number;
  /** true: über Rückmeldequote und Terminquote je Rückmeldung; false: über die Terminquote je Kontaktversuch */
  viaResponses: boolean;
  revenuePerClient: Assumption;
  /** Termin → Abschluss */
  closeRate: Assumption;
  /** Rückmeldung → Termin */
  apptPerTalk: Assumption;
  /** Kontaktversuch → Rückmeldung */
  talkRate: Assumption;
  /** Kontaktversuch → Termin, wenn ohne Rückmeldungen gerechnet wird */
  apptRate: Assumption;
}

export interface SimResult {
  clients: number;
  appointments: number;
  /** Nötige Rückmeldungen; null, wenn direkt aus Kontaktversuchen gerechnet wird */
  talks: number | null;
  contacts: number;
  perDay: { contacts: number; talks: number | null; appointments: number };
  /** Erwartete Zielerreichung beim aktuellen Tempo, null ohne Tempo */
  expected: number | null;
  /** Aktuelles Tempo: Kontaktversuche je gezähltem Tag (28 Tage) */
  pace: number | null;
  /** true, wenn eine Annahme fehlt oder 0 ist */
  incomplete: boolean;
}

export const ASSUMPTION_KEYS = ["revenuePerClient", "closeRate", "apptPerTalk", "talkRate", "apptRate"] as const;
export type AssumptionKey = (typeof ASSUMPTION_KEYS)[number];
export type Assumptions = Pick<SimInput, AssumptionKey>;
/** Vorschlag aus deinen Daten: Annahmen und ob Rückmeldungen belastbar erfasst sind. */
export type Suggestion = Assumptions & { viaResponses: boolean };
/** Eigene Werte im Zielrechner. Fehlt ein Schlüssel, gilt der Vorschlag. */
export type SimOverrides = Partial<Record<AssumptionKey, number>>;

/** Die Annahmen, mit denen gerechnet wird, in der Reihenfolge der Rechnung. */
export const activeKeys = (viaResponses: boolean): AssumptionKey[] =>
  viaResponses ? ["revenuePerClient", "closeRate", "apptPerTalk", "talkRate"] : ["revenuePerClient", "closeRate", "apptRate"];

/**
 * Schlägt Annahmen aus den eigenen Daten vor, mit denselben Quoten wie die
 * Leistungskette und die Monatsrechnung: Abschluss-, Termin- und
 * Rückmeldequote aus den letzten 90 Tagen (ab den Mindestmengen der
 * Leistungskette), Umsatz je Abschluss aus 12 Monaten. Bei zu wenig Daten
 * neutrale Startwerte, als solche gekennzeichnet.
 */
export function suggestAssumptions(L: Ledger, today: DateStr): Suggestion {
  const oy = sumOutcome(L.days, range(addDays(today, -364), today));
  const b = baseRates(L, range(addDays(today, -(BASE_DAYS - 1)), today));
  const clientsName = closingName(L.closing, "clients");
  const t = b.totals;
  const span = `(${BASE_DAYS} Tage)`;
  const noResponses = t.responses
    ? `Startwert: Für eine eigene Quote braucht es mindestens ${num(BASE_MIN.responses)} Rückmeldungen und ${num(BASE_MIN.attempts)} Kontaktversuche in ${BASE_DAYS} Tagen, und nicht weniger Rückmeldungen als Termine.`
    : "Startwert: Rückmeldungen sind nicht erfasst. Zähl sie in der Tagesplanung unter „Ergebnisse des Tages“.";
  return {
    viaResponses: b.response != null && b.apptPerResponse != null,
    revenuePerClient: oy.clients >= 3
      ? { value: Math.round(oy.revenue / oy.clients), source: "data", basis: `${eur(oy.revenue)} Umsatz, ${clientsName}: ${num(oy.clients)} (12 Monate)` }
      : { value: 2500, source: "default", basis: "Startwert ohne Daten. Trag deinen Durchschnitt ein." },
    // Abschlüsse ohne erfassten Termin könnten die Quote über 100 % heben; baseRates deckelt bei 100 %.
    closeRate: b.close != null
      ? { value: b.close, source: "data", basis: `${clientsName}: ${num(t.clients)} aus ${num(t.appointments)} Terminen ${span}` }
      : { value: 0.25, source: "default", basis: `Startwert: Für eine eigene Quote braucht es mindestens ${num(BASE_MIN.appointments)} Termine in ${BASE_DAYS} Tagen.` },
    apptPerTalk: b.apptPerResponse != null
      ? { value: b.apptPerResponse, source: "data", basis: `${num(t.appointments)} Termine aus ${num(t.responses)} Rückmeldungen ${span}` }
      : { value: 0.3, source: "default", basis: noResponses },
    talkRate: b.response != null
      ? { value: b.response, source: "data", basis: `${num(t.responses)} Rückmeldungen aus ${num(t.attempts)} Kontaktversuchen ${span}` }
      : { value: 0.2, source: "default", basis: noResponses },
    apptRate: b.appt != null
      ? { value: b.appt, source: "data", basis: `${num(t.appointments)} Termine aus ${num(t.attempts)} Kontaktversuchen ${span}` }
      : { value: 0.06, source: "default", basis: `Startwert: Für eine eigene Quote braucht es mindestens ${num(BASE_MIN.attempts)} Kontaktversuche und einen Termin in ${BASE_DAYS} Tagen.` },
  };
}

/** Aufrunden mit Toleranz: 21 ÷ 0,7 ergibt im Rechner 30,000…04 und wäre sonst 31. */
const ceilSafe = (x: number) => Math.ceil(x - 1e-9);

/** Rechnet ein Umsatzziel rückwärts in Abschlüsse, Termine, Rückmeldungen und Kontaktversuche. */
export function simulate(input: SimInput, L: Ledger, today: DateStr): SimResult {
  const r = input.revenuePerClient.value;
  const c = input.closeRate.value;
  const incomplete = missingAssumptions(input).length > 0 || !(input.workdays > 0);
  const clients = r > 0 ? ceilSafe(input.revenue / r) : 0;
  const appointments = c > 0 ? ceilSafe(clients / c) : 0;
  let talks: number | null = null;
  let contacts: number;
  if (input.viaResponses) {
    const t = input.apptPerTalk.value;
    const k = input.talkRate.value;
    talks = t > 0 ? ceilSafe(appointments / t) : 0;
    contacts = k > 0 ? ceilSafe(talks / k) : 0;
  } else {
    const a = input.apptRate.value;
    contacts = a > 0 ? ceilSafe(appointments / a) : 0;
  }
  const wd = Math.max(1, input.workdays);
  const days = countedDays(L, today);
  const act = sumActivity(L.days, days).total;
  const pace = days.length >= MIN_DAYS ? act / days.length : null;
  const expected = pace != null && contacts > 0 && !incomplete ? (pace * wd) / contacts : null;
  return {
    clients, appointments, talks, contacts,
    perDay: { contacts: contacts / wd, talks: talks == null ? null : talks / wd, appointments: appointments / wd },
    expected, pace, incomplete,
  };
}

export const ASSUMPTION_INFO: Record<AssumptionKey, { label: string; unit: "eur" | "pct"; hint: string }> = {
  revenuePerClient: { label: "Umsatz je Abschluss", unit: "eur", hint: "Was ein Abschluss im Schnitt an Umsatz bringt." },
  closeRate: { label: "Abschlussquote", unit: "pct", hint: "Anteil der Termine, aus denen ein Abschluss wird." },
  apptPerTalk: { label: "Terminquote je Rückmeldung", unit: "pct", hint: "Anteil der Rückmeldungen, die zu einem Termin führen." },
  talkRate: { label: "Rückmeldequote", unit: "pct", hint: "Anteil der Kontaktversuche, auf die eine Rückmeldung folgt." },
  apptRate: { label: "Terminquote", unit: "pct", hint: "Anteil der Kontaktversuche, aus denen ein Termin wird." },
};

export const fmtAssumption = (k: AssumptionKey, v: number): string => (ASSUMPTION_INFO[k].unit === "eur" ? eur(v) : pct1(v));

/** Höchster eigener Umsatz je Abschluss; schützt vor Tippfehlern mit vielen Nullen. */
const MAX_REVENUE_PER_CLIENT = 10_000_000;

/** Nur gültige eigene Werte: Beträge über 0, Quoten über 0 bis 100 %. Alles andere fällt weg. */
export function normalizeOverrides(raw: unknown): SimOverrides {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: SimOverrides = {};
  for (const k of ASSUMPTION_KEYS) {
    const v = o[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) continue;
    if (v > (ASSUMPTION_INFO[k].unit === "pct" ? 1 : MAX_REVENUE_PER_CLIENT)) continue;
    out[k] = v;
  }
  return out;
}

/** Setzt eigene Werte ein und kennzeichnet sie. Der Vorschlag bleibt in der Begründung sichtbar. */
export function withOverrides<T extends Assumptions>(suggested: T, own: SimOverrides): T {
  const out = { ...suggested };
  for (const k of ASSUMPTION_KEYS) {
    const v = own[k];
    if (v == null) continue;
    const s = suggested[k];
    out[k] = {
      value: v,
      source: "manual",
      basis: `Von dir eingegeben. ${s.source === "data" ? "Deine Daten ergeben" : "Der Startwert ist"} ${fmtAssumption(k, s.value)}.`,
    };
  }
  return out;
}

/** Arbeitstage im Monat: Montag bis Freitag, ohne Tage, die du als Ruhetag markiert hast. */
export function workdaysIn(days: Days, y: number, m: number): { value: number; basis: string } {
  const weekdays = monthDates(y, m).filter((d) => {
    const wd = parseDate(d).getDay();
    return wd !== 0 && wd !== 6;
  });
  const rest = weekdays.filter((d) => isRest(days, d)).length;
  const basis = rest
    ? `Montag bis Freitag (${weekdays.length}), ohne ${rest} ${rest === 1 ? "markierten Ruhetag" : "markierte Ruhetage"}.`
    : `Montag bis Freitag in diesem Monat.`;
  return { value: weekdays.length - rest, basis };
}

export interface SimStep {
  key: "clients" | "appointments" | "talks" | "contacts";
  label: string;
  value: number;
  /** Die Rechnung mit den eingesetzten Zahlen */
  formula: string;
}

/** Die Rechenschritte des Zielrechners zum Nachlesen, jeweils mit eingesetzten Zahlen. */
export function simSteps(input: SimInput, r: SimResult): SimStep[] {
  const up = (exact: number, v: number) => (Math.abs(exact - v) < 1e-9 ? num(v) : `${num1(exact)}, aufgerundet ${num(v)}`);
  const div = (a: number, b: number) => (b > 0 ? a / b : 0);
  const rpc = input.revenuePerClient.value;
  const close = input.closeRate.value;
  const steps: SimStep[] = [
    { key: "clients", label: "Abschlüsse", value: r.clients, formula: `${eur(input.revenue)} ÷ ${eur(rpc)} je Abschluss = ${up(div(input.revenue, rpc), r.clients)}` },
    { key: "appointments", label: "Termine", value: r.appointments, formula: `${num(r.clients)} Abschlüsse ÷ ${pct1(close)} Abschlussquote = ${up(div(r.clients, close), r.appointments)}` },
  ];
  if (input.viaResponses) {
    const appt = input.apptPerTalk.value;
    const talk = input.talkRate.value;
    const talks = r.talks ?? 0;
    steps.push(
      { key: "talks", label: "Rückmeldungen", value: talks, formula: `${num(r.appointments)} Termine ÷ ${pct1(appt)} Terminquote je Rückmeldung = ${up(div(r.appointments, appt), talks)}` },
      { key: "contacts", label: "Kontaktversuche", value: r.contacts, formula: `${num(talks)} Rückmeldungen ÷ ${pct1(talk)} Rückmeldequote = ${up(div(talks, talk), r.contacts)}` },
    );
  } else {
    const rate = input.apptRate.value;
    steps.push({ key: "contacts", label: "Kontaktversuche", value: r.contacts, formula: `${num(r.appointments)} Termine ÷ ${pct1(rate)} Terminquote = ${up(div(r.appointments, rate), r.contacts)}` });
  }
  return steps;
}

/** Welche der verwendeten Annahmen 0 sind und das Rückwärtsrechnen verhindern. */
export function missingAssumptions(input: SimInput): AssumptionKey[] {
  return activeKeys(input.viaResponses).filter((k) => !(input[k].value > 0));
}

export interface Lever {
  key: AssumptionKey | "pace";
  label: string;
  /** Heutiger Wert, formatiert */
  from: string;
  /** Wert, der bei deinem Tempo reicht, formatiert */
  to: string;
}

/**
 * Hebel, wenn dein Tempo nicht reicht: entweder mehr Kontaktversuche pro
 * Arbeitstag oder eine der verwendeten Größen um den Faktor nötig ÷ Tempo
 * höher. Jede Größe wirkt in der Kette gleich stark; eine Quote über 100 %
 * fällt als Hebel weg. Leer, wenn das Tempo reicht oder fehlt.
 */
export function levers(input: SimInput, r: SimResult): Lever[] {
  if (r.pace == null || r.incomplete || r.contacts <= 0 || r.pace <= 0) return [];
  const need = r.perDay.contacts;
  if (r.pace >= need) return [];
  const f = need / r.pace;
  const out: Lever[] = [{ key: "pace", label: "Kontaktversuche pro Arbeitstag", from: num1(r.pace), to: num1(need) }];
  for (const k of activeKeys(input.viaResponses)) {
    const v = input[k].value;
    const next = v * f;
    if (ASSUMPTION_INFO[k].unit === "pct" && next > 1) continue;
    out.push({ key: k, label: ASSUMPTION_INFO[k].label, from: fmtAssumption(k, v), to: fmtAssumption(k, next) });
  }
  return out;
}

// ---------- Hilfen ----------

function mondayOf(d: DateStr): DateStr {
  const wd = (parseDate(d).getDay() + 6) % 7;
  return addDays(d, -wd);
}

const MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const fmtDay = (d: DateStr) => {
  const dt = parseDate(d);
  return `${dt.getDate()}. ${MON[dt.getMonth()]} ${dt.getFullYear()}`;
};
const weekLabel = (mo: DateStr) => `Woche ab ${fmtDay(mo)}`;
const monthLabel = (k: string) => `${MON[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;

/** Ganze Woche als Datumsliste (für Berichte). */
export const weekDates = (today: DateStr) => spanDates("week", today);
export { daysBetween };
