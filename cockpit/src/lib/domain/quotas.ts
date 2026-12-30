/**
 * Kennzahlen mit offengelegter Grundlage. Übernommen aus dem Prototyp.
 * Jede Quote nennt Zähler (a), Nenner (b) und einen Satz zur Rechnung.
 * Ohne Nenner ist der Wert null und wird als „–“ angezeigt.
 */
import { CHANNELS, type ChannelId } from "./catalog";
import type { DateStr } from "./dates";
import { sumActivity, sumOutcome, type ActivitySum, type Days, type OutcomeSum } from "./performance";

export interface Quota {
  v: number | null;
  a: number;
  b: number | null;
  def: string;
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
  kanal: ChannelQuota[];
}

const q = (a: number, b: number): number | null => (b > 0 ? a / b : null);

/** Quoten eines Zeitraums, alle aus dem Tagesprotokoll. */
export function quotas(days: Days, dates: readonly DateStr[]): Quotas {
  const activity = sumActivity(days, dates);
  const outcome = sumOutcome(days, dates);
  return {
    activity,
    outcome,
    terminierung: {
      v: q(outcome.appointments, activity.total), a: outcome.appointments, b: activity.total,
      def: "Termine im Zeitraum geteilt durch alle Kontaktversuche im Zeitraum (Online + Offline + TTV + Calls).",
    },
    rueckmeldung: {
      // Ohne gezählte Rückmeldung steht „–“: Nicht gezählt ist nicht dasselbe wie keine.
      v: outcome.responses > 0 ? q(outcome.responses, activity.total) : null, a: outcome.responses, b: activity.total,
      def: "Rückmeldungen im Zeitraum geteilt durch alle Kontaktversuche im Zeitraum. Rückmeldungen zählst du in der Tagesplanung.",
    },
    abschluss: {
      // Mehr Abschlüsse als Termine (ohne erfassten Termin) zählen als 100 %.
      v: outcome.appointments > 0 ? Math.min(1, outcome.clients / outcome.appointments) : null, a: outcome.clients, b: outcome.appointments,
      def: "Abschlüsse im Zeitraum geteilt durch Termine im Zeitraum, höchstens 100 %. Als Abschluss zählt das erste Feld im Bereich „Abschluss“ der Tagesplanung.",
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
