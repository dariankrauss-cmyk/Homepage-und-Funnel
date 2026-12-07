/**
 * Kennzahlen mit offengelegter Grundlage. Übernommen aus dem Prototyp.
 * Jede Quote nennt Zähler (a), Nenner (b) und einen Satz zur Rechnung.
 * Ohne Nenner ist der Wert null und wird als „–“ angezeigt.
 */
import { CHANNELS, type ChannelId } from "./catalog";
import { daysBetween, type DateStr } from "./dates";
import type { Contact } from "./contacts";
import { sumActivity, sumOutcome, type ActivitySum, type Days, type OutcomeSum } from "./performance";

export interface Quota {
  v: number | null;
  a: number;
  b: number | null;
  def: string;
}

export interface FunnelStep {
  label: string;
  value: number;
}

/** Trichter über den Gesamtbestand: wie viele Kontakte haben welche Stufe je erreicht. */
export function funnel(contacts: readonly Contact[]): FunnelStep[] {
  const at = (n: number) => contacts.filter((c) => c.maxStage >= n).length;
  return [
    { label: "Kontakte", value: contacts.length },
    { label: "Kontaktiert", value: at(1) },
    { label: "Gespräche", value: at(2) },
    { label: "Termine", value: at(3) },
    { label: "Beratungen", value: at(4) },
    { label: "Abschlüsse", value: at(5) },
  ];
}

export interface StageConversion extends FunnelStep {
  /** Anteil an der Stufe davor; null für die erste Stufe oder wenn davor niemand war */
  fromPrev: number | null;
  /** Anteil an allen Kontakten; null ohne Kontakte */
  fromStart: number | null;
  /** Gegenüber der Stufe davor nicht weitergekommen */
  lost: number;
}

/** Ab so vielen Kontakten auf der Stufe davor wird ein Engpass benannt. */
export const BOTTLENECK_MIN = 5;

/**
 * Konversion über alle Stufen der Namensliste: Anteil an der Stufe davor und
 * am Start. Der Engpass ist der Übergang mit der kleinsten Quote, sofern auf
 * der Stufe davor mindestens BOTTLENECK_MIN Kontakte waren.
 */
export function stageConversion(contacts: readonly Contact[]): { steps: StageConversion[]; bottleneck: number | null } {
  const f = funnel(contacts);
  const start = f[0].value;
  const steps = f.map((st, i) => {
    const prev = i > 0 ? f[i - 1].value : 0;
    return {
      ...st,
      fromPrev: i > 0 && prev > 0 ? st.value / prev : null,
      fromStart: start > 0 ? st.value / start : null,
      lost: i > 0 ? Math.max(0, prev - st.value) : 0,
    };
  });
  let bottleneck: number | null = null;
  steps.forEach((st, i) => {
    if (i === 0 || st.fromPrev == null || f[i - 1].value < BOTTLENECK_MIN) return;
    if (bottleneck == null || st.fromPrev < (steps[bottleneck].fromPrev ?? 1)) bottleneck = i;
  });
  return { steps, bottleneck };
}

export interface ChannelQuota {
  id: ChannelId;
  name: string;
  activity: number;
  appointments: number;
  q: number | null;
}

export interface Quotas {
  activity: ActivitySum;
  outcome: OutcomeSum;
  terminierung: Quota;
  rueckmeldung: Quota;
  abschluss: Quota;
  proMandant: Quota;
  proVp: Quota;
  dauer: Quota;
  kanal: ChannelQuota[];
}

const q = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function quotas(days: Days, contacts: readonly Contact[], dates: readonly DateStr[]): Quotas {
  const activity = sumActivity(days, dates);
  const outcome = sumOutcome(days, dates);
  const f = funnel(contacts);
  const kontaktiert = f[1].value;
  const gespraeche = f[2].value;
  const termine = f[3].value;
  const gewonnen = f[5].value;
  const mandanten = contacts.filter((c) => c.status === "gewonnen" && c.potential === "mandant").length;
  const partner = contacts.filter((c) => c.status === "gewonnen" && c.potential === "vp").length;
  const won = contacts.filter((c) => c.firstContact && c.wonAt);
  const dauer = won.length
    ? won.reduce((s, c) => s + Math.max(0, daysBetween(c.firstContact, c.wonAt)), 0) / won.length
    : null;
  return {
    activity,
    outcome,
    terminierung: {
      v: q(outcome.appointments, activity.total), a: outcome.appointments, b: activity.total,
      def: "Termine im Zeitraum geteilt durch alle Kontaktversuche im Zeitraum (Online + Offline + TTV + Calls).",
    },
    rueckmeldung: {
      v: q(gespraeche, kontaktiert), a: gespraeche, b: kontaktiert,
      def: "Kontakte, die mindestens bis „Im Gespräch“ gekommen sind, geteilt durch alle jemals kontaktierten Kontakte.",
    },
    abschluss: {
      v: q(gewonnen, termine), a: gewonnen, b: termine,
      def: "Gewonnene Kontakte geteilt durch Kontakte, die mindestens einen Termin hatten.",
    },
    proMandant: {
      v: mandanten > 0 ? kontaktiert / mandanten : null, a: kontaktiert, b: mandanten,
      def: "Kontaktierte Kontakte geteilt durch gewonnene Mandanten.",
    },
    proVp: {
      v: partner > 0 ? kontaktiert / partner : null, a: kontaktiert, b: partner,
      def: "Kontaktierte Kontakte geteilt durch gewonnene Vertriebspartner.",
    },
    dauer: {
      v: dauer, a: won.length, b: null,
      def: "Durchschnittliche Tage vom ersten Kontakt bis zum Abschluss, über alle gewonnenen Kontakte mit beiden Daten.",
    },
    kanal: CHANNELS.map((c) => ({
      id: c.id,
      name: c.name,
      activity: activity[c.id],
      appointments: outcome.byChannel[c.id],
      q: q(outcome.byChannel[c.id], activity[c.id]),
    })),
  };
}

export interface Goal {
  appointments: number;
  clients: number;
  partners: number;
  revenue: number;
}

/** Ziele je Zeitraum, Schlüssel "YYYY-MM" (Monat) oder "YYYY" (Jahr). */
export type Goals = Record<string, Goal>;

export const EMPTY_GOAL: Goal = { appointments: 0, clients: 0, partners: 0, revenue: 0 };

export function normalizeGoal(raw: unknown): Goal {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => Math.max(0, Number(v) || 0);
  return {
    appointments: n(r.appointments ?? r.term),
    clients: n(r.clients ?? r.mand),
    partners: n(r.partners ?? r.vp),
    revenue: n(r.revenue ?? r.umsatz),
  };
}

/** Output-Erfüllung: Mittel der gesetzten Ziele, je Ziel höchstens 100 %. */
export function outputPerf(days: Days, dates: readonly DateStr[], goal: Goal | undefined): number | null {
  const g = goal ?? EMPTY_GOAL;
  const o = sumOutcome(days, dates);
  const parts: number[] = [];
  if (g.appointments > 0) parts.push(Math.min(o.appointments / g.appointments, 1));
  if (g.clients > 0) parts.push(Math.min(o.clients / g.clients, 1));
  if (g.partners > 0) parts.push(Math.min(o.partners / g.partners, 1));
  if (g.revenue > 0) parts.push(Math.min(o.revenue / g.revenue, 1));
  if (!parts.length) return null;
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}
