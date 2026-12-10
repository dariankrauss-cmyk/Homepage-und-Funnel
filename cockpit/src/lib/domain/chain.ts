/**
 * Leistungskette: Kontaktversuche → Rückmeldungen → Termine → Abschlüsse → Umsatz.
 *
 * Grundlagen:
 * - Kontaktversuche (Zähler der Kanal-Aufgaben), Termine, Abschlüsse
 *   (gewonnene Mandanten) und Umsatz stammen aus dem Tagesprotokoll.
 * - Rückmeldungen stammen aus der Namensliste: Kontakte, die im Zeitraum zum
 *   ersten Mal mindestens „Im Gespräch“ erreicht haben (laut Verlauf). Wer die
 *   Namensliste nicht führt, sieht „nicht erfasst“ statt einer 0.
 *
 * Vergleich: Jede Quote steht neben deiner eigenen Quote aus den 90 Tagen vor
 * dem Zeitraum. Lücke einer Stufe = was bei deiner üblichen Quote aus der
 * Stufe davor geworden wäre, minus was wirklich daraus wurde (nur wenn
 * positiv). Bei den Kontaktversuchen ist der Maßstab dein Soll. Jede Lücke
 * wird über deine übrigen üblichen Quoten in Euro umgerechnet; die größte ist
 * das größte Potenzial. Fehlt eine Grundlage, steht null statt einer Schätzung.
 */
import { STATUSES } from "./catalog";
import type { Contact } from "./contacts";
import { addDays, daysInMonth, parseDate, range, ymd, type DateStr } from "./dates";
import { eur, num, num1, pct1 } from "./format";
import { countsFrom, isRest, sumActivity, sumOutcome, type Ledger } from "./performance";
import { targetOf, tasksOn } from "./tasks";
import type { Goal } from "./quotas";

export type StepKey = "attempts" | "responses" | "appointments" | "clients" | "revenue";

export const STEP_LABELS: Record<StepKey, string> = {
  attempts: "Kontaktversuche", responses: "Rückmeldungen", appointments: "Termine", clients: "Abschlüsse", revenue: "Umsatz",
};

/** Ab diesen Mengen im Vergleichszeitraum gilt eine eigene Quote als belastbar. */
export const BASE_MIN = { attempts: 30, responses: 5, appointments: 5, clients: 2 } as const;
/** Länge des Vergleichszeitraums vor dem gewählten Zeitraum. */
export const BASE_DAYS = 90;

const CHANNEL_TASKS = ["online", "offline", "ttv", "calls"];

export interface ChainStep {
  key: StepKey;
  label: string;
  /** Wert im Zeitraum; null, wenn nicht erfasst */
  value: number | null;
  /** Quote aus der Stufe davor im Zeitraum, null ohne Grundlage */
  rate: number | null;
  /** Deine Quote im Vergleichszeitraum, null ohne belastbare Grundlage */
  base: number | null;
  /** Name der Quote, z. B. „Abschlussquote“; leer bei der ersten Stufe */
  rateLabel: string;
  /** Zähler und Nenner der Quote im Zeitraum, z. B. „9 aus 89 Kontaktversuchen“ */
  rateBasis: string;
  /** Zähler und Nenner der Vergleichsquote */
  baseBasis: string;
  /** Was bei deiner üblichen Quote (bzw. deinem Soll) mehr herausgekommen wäre; null ohne Vergleich */
  gap: number | null;
  /** Die Lücke in Euro, über deine übrigen Quoten gerechnet; null, wenn eine Quote fehlt */
  gapEur: number | null;
  /** Rechenweg der Lücke mit eingesetzten Zahlen */
  gapWhy: string;
  source: "tag" | "npl";
}

export interface Chain {
  steps: ChainStep[];
  /** Stufe mit der größten Lücke in Euro; null ohne belastbaren Vergleich */
  leak: StepKey | null;
  /** true: Termine werden aus Rückmeldungen gerechnet; false: direkt aus Kontaktversuchen */
  viaResponses: boolean;
  /** Warum Rückmeldungen fehlen oder nicht in die Rechnung gehen */
  note: string | null;
  /** Soll der Kontaktversuche im Zeitraum (Tagesziele der Kanal-Aufgaben), null ohne Kanal-Aufgaben */
  activityTarget: number | null;
}

/** Stufe eines Statusnamens aus dem Verlauf, z. B. „Im Gespräch“ → 2. */
const STAGE_BY_NAME = new Map(STATUSES.map((s) => [s.name, s.stage]));
const STATUS_LINE = /^Status: (.+) → (.+)$/;

/**
 * Tag der ersten Rückmeldung eines Kontakts laut Verlauf: der erste Wechsel
 * von unter „Im Gespräch“ auf „Im Gespräch“ oder weiter. null, wenn der
 * Verlauf keinen solchen Wechsel enthält.
 */
export function firstResponse(c: Contact): DateStr | null {
  for (const e of [...c.history].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const m = STATUS_LINE.exec(e.text);
    if (!m) continue;
    const from = STAGE_BY_NAME.get(m[1].trim());
    const to = STAGE_BY_NAME.get(m[2].trim());
    if (from != null && to != null && from < 2 && to >= 2) return e.date;
  }
  return null;
}

/** Rückmeldungen im Zeitraum: Kontakte mit erster Rückmeldung an einem dieser Tage. */
export function responsesIn(contacts: readonly Contact[], dates: readonly DateStr[]): number {
  if (!dates.length) return 0;
  const from = dates[0];
  const to = dates[dates.length - 1];
  let n = 0;
  for (const c of contacts) {
    const d = firstResponse(c);
    if (d && d >= from && d <= to) n++;
  }
  return n;
}

/** Soll der Kontaktversuche: Tagesziele der Kanal-Aufgaben an gezählten Tagen bis heute. */
export function activityTarget(L: Ledger, dates: readonly DateStr[], today: DateStr): number | null {
  const from = countsFrom(L.days, today);
  let target = 0;
  let any = false;
  for (const d of dates) {
    if (d > today || d < from || isRest(L.days, d)) continue;
    for (const t of tasksOn(L.versions, d)) {
      if (!CHANNEL_TASKS.includes(t.id)) continue;
      any = true;
      target += targetOf(t);
    }
  }
  return any ? target : null;
}

interface Totals {
  attempts: number;
  responses: number;
  appointments: number;
  clients: number;
  revenue: number;
}

function totals(L: Ledger, contacts: readonly Contact[], dates: readonly DateStr[]): Totals {
  const a = sumActivity(L.days, dates);
  const o = sumOutcome(L.days, dates);
  return { attempts: a.total, responses: responsesIn(contacts, dates), appointments: o.appointments, clients: o.clients, revenue: o.revenue };
}

const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);

/** Eigene Quoten aus einem Zeitraum, jeweils nur ab den Mindestmengen. */
export interface BaseRates {
  /** Rückmeldung je Kontaktversuch */
  response: number | null;
  /** Termin je Rückmeldung */
  apptPerResponse: number | null;
  /** Termin je Kontaktversuch */
  appt: number | null;
  /** Abschluss je Termin */
  close: number | null;
  /** Umsatz je Abschluss */
  revenuePerClient: number | null;
  totals: Totals;
  /** Rückmeldungen passen zu den Terminen (mindestens so viele) und reichen für eine Quote */
  responsesOk: boolean;
}

export function baseRates(L: Ledger, contacts: readonly Contact[], dates: readonly DateStr[]): BaseRates {
  const t = totals(L, contacts, dates);
  const responsesOk = t.responses >= BASE_MIN.responses && t.responses >= t.appointments;
  return {
    response: responsesOk && t.attempts >= BASE_MIN.attempts ? ratio(t.responses, t.attempts) : null,
    apptPerResponse: responsesOk ? ratio(t.appointments, t.responses) : null,
    appt: t.attempts >= BASE_MIN.attempts && t.appointments > 0 ? ratio(t.appointments, t.attempts) : null,
    // Mehr Abschlüsse als Termine kann es nicht geben (Abschlüsse ohne erfassten Termin).
    close: t.appointments >= BASE_MIN.appointments ? Math.min(1, t.clients / t.appointments) : null,
    revenuePerClient: t.clients >= BASE_MIN.clients ? t.revenue / t.clients : null,
    totals: t,
    responsesOk,
  };
}

/** Die 90 Tage vor dem ersten Tag des Zeitraums. */
export const baseWindow = (dates: readonly DateStr[]): DateStr[] =>
  dates.length ? range(addDays(dates[0], -BASE_DAYS), addDays(dates[0], -1)) : [];

const fmt = (k: StepKey, v: number) => (k === "revenue" ? eur(v) : num(v));
/** Eine Nachkommastelle, aber ganze Zahlen ohne „,0“. */
const n1 = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? num(r) : num1(r);
};
const unitFor = (k: StepKey, n: number): string => {
  const one: Record<StepKey, string> = { attempts: "Kontaktversuch", responses: "Rückmeldung", appointments: "Termin", clients: "Abschluss", revenue: "Euro" };
  const many: Record<StepKey, string> = { attempts: "Kontaktversuchen", responses: "Rückmeldungen", appointments: "Terminen", clients: "Abschlüssen", revenue: "Euro" };
  return n === 1 ? one[k] : many[k];
};

/**
 * Die Leistungskette eines Zeitraums. dates darf künftige Tage enthalten,
 * gezählt wird bis heute.
 */
export function chain(L: Ledger, contacts: readonly Contact[], dates: readonly DateStr[], today: DateStr): Chain {
  const cur = dates.filter((d) => d <= today);
  const t = totals(L, contacts, cur);
  const b = baseRates(L, contacts, baseWindow(cur));
  const soll = activityTarget(L, cur, today);

  // Rückmeldungen rechnen nur mit, wenn sie im Zeitraum und davor zu den Terminen passen.
  const curResponsesOk = t.responses > 0 && t.responses >= t.appointments;
  const anyResponses = t.responses > 0 || b.totals.responses > 0;
  const viaResponses = curResponsesOk && b.responsesOk;
  let note: string | null = null;
  if (!anyResponses) note = "Rückmeldungen sind nicht erfasst. Sie entstehen, wenn du in der Namensliste den Status auf „Im Gespräch“ oder weiter setzt.";
  else if (!curResponsesOk && t.responses < t.appointments) note = `In der Namensliste sind weniger Rückmeldungen erfasst (${num(t.responses)}) als Termine (${num(t.appointments)}). Termine werden deshalb direkt aus den Kontaktversuchen gerechnet.`;
  else if (!viaResponses) note = "Für eine eigene Rückmeldequote fehlen im Vergleichszeitraum genug erfasste Rückmeldungen. Termine werden deshalb direkt aus den Kontaktversuchen gerechnet.";

  // Euro je Einheit einer Stufe, über die üblichen Quoten der Stufen danach.
  const perEur = {
    revenue: 1,
    clients: b.revenuePerClient,
    appointments: b.close != null && b.revenuePerClient != null ? b.close * b.revenuePerClient : null,
    responses: b.apptPerResponse != null && b.close != null && b.revenuePerClient != null ? b.apptPerResponse * b.close * b.revenuePerClient : null,
    attempts: (() => {
      const appt = viaResponses && b.response != null && b.apptPerResponse != null ? b.response * b.apptPerResponse : b.appt;
      return appt != null && b.close != null && b.revenuePerClient != null ? appt * b.close * b.revenuePerClient : null;
    })(),
  } satisfies Record<StepKey, number | null>;

  const gapOf = (key: StepKey, input: number, base: number | null, actual: number, label: string) => {
    if (base == null) return { gap: null, gapEur: null, gapWhy: "" };
    const expected = input * base;
    const gap = Math.max(0, expected - actual);
    const per = perEur[key];
    const shown = key === "revenue" ? eur(expected) : n1(expected);
    return {
      gap,
      gapEur: per == null ? null : gap * per,
      gapWhy: `Bei deiner üblichen ${label} (${key === "revenue" ? eur(base) : pct1(base)}) wären es ${shown} gewesen, erreicht sind ${fmt(key, actual)}.`,
    };
  };

  const steps: ChainStep[] = [];
  // 1. Kontaktversuche gegen das Soll
  {
    const gap = soll != null ? Math.max(0, soll - t.attempts) : null;
    steps.push({
      key: "attempts", label: STEP_LABELS.attempts, value: t.attempts, rate: null, base: null,
      rateLabel: "", rateBasis: soll != null ? `${num(t.attempts)} von ${num(soll)} Soll` : `${num(t.attempts)} im Zeitraum`, baseBasis: "",
      gap, gapEur: gap != null && perEur.attempts != null ? gap * perEur.attempts : null,
      gapWhy: soll != null ? `Soll aus den Tageszielen deiner Kanal-Aufgaben: ${num(soll)}, erreicht ${num(t.attempts)}.` : "",
      source: "tag",
    });
  }
  // 2. Rückmeldungen
  {
    const g = viaResponses ? gapOf("responses", t.attempts, b.response, t.responses, "Rückmeldequote") : { gap: null, gapEur: null, gapWhy: "" };
    steps.push({
      key: "responses", label: STEP_LABELS.responses, value: anyResponses ? t.responses : null,
      rate: viaResponses ? ratio(t.responses, t.attempts) : null, base: viaResponses ? b.response : null,
      rateLabel: "Rückmeldequote",
      rateBasis: anyResponses ? `${num(t.responses)} aus ${num(t.attempts)} ${unitFor("attempts", t.attempts)}` : "nicht erfasst",
      baseBasis: viaResponses ? `${num(b.totals.responses)} aus ${num(b.totals.attempts)} in den ${BASE_DAYS} Tagen davor` : "",
      ...g, source: "npl",
    });
  }
  // 3. Termine
  {
    const input = viaResponses ? t.responses : t.attempts;
    const base = viaResponses ? b.apptPerResponse : b.appt;
    const label = viaResponses ? "Terminquote je Rückmeldung" : "Terminquote";
    const from: StepKey = viaResponses ? "responses" : "attempts";
    const baseN = viaResponses ? b.totals.responses : b.totals.attempts;
    steps.push({
      key: "appointments", label: STEP_LABELS.appointments, value: t.appointments,
      rate: ratio(t.appointments, input), base, rateLabel: label,
      rateBasis: `${num(t.appointments)} aus ${num(input)} ${unitFor(from, input)}`,
      baseBasis: base != null ? `${num(b.totals.appointments)} aus ${num(baseN)} in den ${BASE_DAYS} Tagen davor` : "",
      ...gapOf("appointments", input, base, t.appointments, label), source: "tag",
    });
  }
  // 4. Abschlüsse
  steps.push({
    key: "clients", label: STEP_LABELS.clients, value: t.clients,
    rate: t.appointments > 0 ? Math.min(1, t.clients / t.appointments) : null, base: b.close, rateLabel: "Abschlussquote",
    rateBasis: `${num(t.clients)} aus ${num(t.appointments)} ${unitFor("appointments", t.appointments)}`,
    baseBasis: b.close != null ? `${num(b.totals.clients)} aus ${num(b.totals.appointments)} in den ${BASE_DAYS} Tagen davor` : "",
    ...gapOf("clients", t.appointments, b.close, t.clients, "Abschlussquote"), source: "tag",
  });
  // 5. Umsatz
  steps.push({
    key: "revenue", label: STEP_LABELS.revenue, value: t.revenue,
    rate: ratio(t.revenue, t.clients), base: b.revenuePerClient, rateLabel: "Umsatz je Abschluss",
    rateBasis: t.clients > 0 ? `${eur(t.revenue)} aus ${num(t.clients)} ${unitFor("clients", t.clients)}` : "noch kein Abschluss",
    baseBasis: b.revenuePerClient != null ? `${eur(b.totals.revenue)} aus ${num(b.totals.clients)} in den ${BASE_DAYS} Tagen davor` : "",
    ...gapOf("revenue", t.clients, b.revenuePerClient, t.revenue, "Umsatz je Abschluss"), source: "tag",
  });

  let leak: StepKey | null = null;
  let best = 0;
  for (const s of steps) {
    if (s.gapEur != null && s.gapEur > best + 1e-9) {
      best = s.gapEur;
      leak = s.key;
    }
  }
  return { steps, leak, viaResponses, note, activityTarget: soll };
}

// ---------- Was für das Monatsziel nötig ist ----------

export interface MonthNeed {
  /** Noch nötige Abschlüsse, Termine und Kontaktversuche bis Monatsende */
  clients: number;
  appointments: number;
  attempts: number;
  /** Verbleibende Arbeitstage ab heute (Mo–Fr, ohne markierte Ruhetage) */
  workdays: number;
  /** Nötige Kontaktversuche je verbleibendem Arbeitstag */
  attemptsPerDay: number | null;
  /** Bisherige Kontaktversuche je gezähltem Tag im Monat, null ohne gezählten Tag */
  pacePerDay: number | null;
  /** Rechenweg mit eingesetzten Zahlen */
  steps: string[];
  /** Grund, wenn nichts gerechnet werden kann */
  missing: string | null;
}

/** Arbeitstage von heute bis Monatsende: Montag bis Freitag, ohne markierte Ruhetage. */
export function workdaysLeft(L: Ledger, today: DateStr): number {
  const dt = parseDate(today);
  const y = dt.getFullYear();
  const m = dt.getMonth();
  let n = 0;
  for (let day = dt.getDate(); day <= daysInMonth(y, m); day++) {
    const wd = new Date(y, m, day).getDay();
    if (wd !== 0 && wd !== 6 && !isRest(L.days, ymd(y, m, day))) n++;
  }
  return n;
}

/**
 * Rückwärts vom Monatsziel: Was fehlt noch an Abschlüssen, Terminen und
 * Kontaktversuchen, mit deinen Quoten der letzten 90 Tage. Umsatz- und
 * Mandantenziel: es gilt das, was mehr Abschlüsse verlangt; ebenso beim
 * Terminziel. Ohne eigene Quoten wird nichts geschätzt.
 */
export function monthNeed(L: Ledger, contacts: readonly Contact[], goal: Goal | undefined, today: DateStr): MonthNeed {
  const dt = parseDate(today);
  const y = dt.getFullYear();
  const m = dt.getMonth();
  const monthSoFar = range(ymd(y, m, 1), today);
  const o = sumOutcome(L.days, monthSoFar);
  const r = baseRates(L, contacts, range(addDays(today, -(BASE_DAYS - 1)), today));
  const workdays = workdaysLeft(L, today);
  const counted = monthSoFar.filter((d) => d >= countsFrom(L.days, today) && !isRest(L.days, d) && d < today);
  const pacePerDay = counted.length ? sumActivity(L.days, counted).total / counted.length : null;
  const empty = (missing: string): MonthNeed => ({ clients: 0, appointments: 0, attempts: 0, workdays, attemptsPerDay: null, pacePerDay, steps: [], missing });
  const g = goal;
  if (!g || (g.revenue <= 0 && g.clients <= 0 && g.appointments <= 0)) return empty("Kein Monatsziel für Umsatz, Mandanten oder Termine gesetzt.");
  const ceil = (x: number) => Math.max(0, Math.ceil(x - 1e-9));
  const steps: string[] = [];
  let clients = 0;
  if (g.revenue > 0) {
    if (r.revenuePerClient == null) return empty(`Für den Umsatz je Abschluss fehlen Daten: mindestens ${BASE_MIN.clients} Abschlüsse mit Umsatz in den letzten ${BASE_DAYS} Tagen.`);
    const left = Math.max(0, g.revenue - o.revenue);
    clients = ceil(left / r.revenuePerClient);
    steps.push(`Umsatz: noch ${eur(left)} ÷ ${eur(r.revenuePerClient)} je Abschluss = ${num(clients)} Abschlüsse`);
  }
  if (g.clients > 0) {
    const left = ceil(g.clients - o.clients);
    if (left > clients) {
      clients = left;
      steps.push(`Mandantenziel: noch ${num(left)} Abschlüsse`);
    }
  }
  let appointments = 0;
  if (clients > 0) {
    if (r.close == null) return empty(`Für die Abschlussquote fehlen Daten: mindestens ${BASE_MIN.appointments} Termine in den letzten ${BASE_DAYS} Tagen.`);
    appointments = ceil(clients / r.close);
    steps.push(`${num(clients)} Abschlüsse ÷ ${pct1(r.close)} Abschlussquote = ${num(appointments)} Termine`);
  }
  if (g.appointments > 0) {
    const left = ceil(g.appointments - o.appointments);
    if (left > appointments) {
      appointments = left;
      steps.push(`Terminziel: noch ${num(left)} Termine`);
    }
  }
  let attempts = 0;
  if (appointments > 0) {
    if (r.appt == null) return empty(`Für die Terminquote fehlen Daten: mindestens ${BASE_MIN.attempts} Kontaktversuche und ein Termin in den letzten ${BASE_DAYS} Tagen.`);
    attempts = ceil(appointments / r.appt);
    steps.push(`${num(appointments)} Termine ÷ ${pct1(r.appt)} Terminquote = ${num(attempts)} Kontaktversuche`);
  }
  const attemptsPerDay = workdays > 0 ? attempts / workdays : null;
  if (attemptsPerDay != null && attempts > 0) steps.push(`${num(attempts)} Kontaktversuche ÷ ${num(workdays)} Arbeitstage = ${num(Math.ceil(attemptsPerDay))} pro Arbeitstag`);
  return { clients, appointments, attempts, workdays, attemptsPerDay, pacePerDay, steps, missing: null };
}
