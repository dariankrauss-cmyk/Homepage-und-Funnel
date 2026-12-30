/**
 * Erfolge (optional, in den Einstellungen abschaltbar). Bewusst nüchtern:
 * Stufen statt Punkteregen, Meilensteine aus echten Ereignissen, eine
 * Wochen-Challenge aus deiner schwächsten Stelle. Alles aus den eigenen Daten.
 */
import { CHANNELS, type ChannelId } from "./catalog";
import type { Contact } from "./contacts";
import { addDays, range, type DateStr } from "./dates";
import { num } from "./format";
import { longestStreak } from "./intelligence";
import { countsFrom, dayPerf, isRest, streak, STREAK_THRESHOLD, sumActivity, sumOutcome, type Ledger } from "./performance";
import { spanDates } from "./periods";
import { tasksOn, targetOf } from "./tasks";

export const LEVELS = [
  { at: 0, name: "Start" },
  { at: 50, name: "Im Rhythmus" },
  { at: 150, name: "Etabliert" },
  { at: 350, name: "Fortgeschritten" },
  { at: 700, name: "Profi" },
  { at: 1200, name: "Experte" },
  { at: 2000, name: "Spitzenklasse" },
] as const;

export interface Level {
  index: number;
  name: string;
  points: number;
  next: { name: string; at: number } | null;
  /** Fortschritt zur nächsten Stufe, 0 bis 1 */
  progress: number;
  def: string;
}

/** Ein Punkt je voll erfüllter Tag, anteilig darunter. Ruhetage zählen nicht. */
export function level(L: Ledger, today: DateStr): Level {
  const from = countsFrom(L.days, today);
  let points = 0;
  for (const d of Object.keys(L.days)) {
    if (d < from || d > today || isRest(L.days, d)) continue;
    points += dayPerf(L, d) ?? 0;
  }
  points = Math.round(points * 10) / 10;
  let index = 0;
  for (let i = 0; i < LEVELS.length; i++) if (points >= LEVELS[i].at) index = i;
  const next = LEVELS[index + 1] ?? null;
  const cur = LEVELS[index];
  return {
    index, name: cur.name, points,
    next: next ? { name: next.name, at: next.at } : null,
    progress: next ? (points - cur.at) / (next.at - cur.at) : 1,
    def: "Jeder Tag zählt mit seinem Erfüllungsgrad: 100 % ergibt einen Punkt, 50 % einen halben.",
  };
}

export interface Milestone {
  id: string;
  name: string;
  done: boolean;
  detail: string;
}

/**
 * Meilensteine aus den Tageswerten. Gewonnene Kontakte der früheren
 * Namensliste zählen weiter als Abschlüsse, damit erreichte Meilensteine
 * erreicht bleiben.
 */
export function milestones(L: Ledger, contacts: readonly Contact[], today: DateStr): Milestone[] {
  const all = Object.keys(L.days).filter((d) => d <= today);
  const total = sumOutcome(L.days, all);
  const act = sumActivity(L.days, all);
  const ls = longestStreak(L, today).n;
  const won = contacts.filter((c) => c.status === "gewonnen").length;
  const m = (id: string, name: string, have: number, need: number, unit: string): Milestone => ({
    id, name, done: have >= need, detail: `${num(Math.min(have, need))} von ${num(need)} ${unit}`,
  });
  return [
    m("days7", "Erste Woche", all.length, 7, "Tagen mit Einträgen"),
    m("streak7", "Sieben Tage in Folge", ls, 7, "Tagen Serie"),
    m("streak30", "Dreißig Tage in Folge", ls, 30, "Tagen Serie"),
    m("act1000", "1.000 Kontaktversuche", act.total, 1000, "Versuchen"),
    m("appt50", "50 Termine", total.appointments, 50, "Terminen"),
    m("won1", "Erster Abschluss", Math.max(won, total.clients + total.partners), 1, "Abschlüssen"),
    m("won10", "Zehn Abschlüsse", Math.max(won, total.clients + total.partners), 10, "Abschlüssen"),
  ];
}

export interface Challenge {
  channel: ChannelId;
  title: string;
  target: number;
  done: number;
  progress: number;
  def: string;
}

/**
 * Wochen-Challenge: der Kanal mit der geringsten Erfüllung der Vorwoche,
 * Ziel 20 % über ihrem Wert, mindestens das Wochensoll.
 */
export function weeklyChallenge(L: Ledger, today: DateStr): Challenge | null {
  const week = spanDates("week", today);
  const prev = range(addDays(week[0], -7), addDays(week[0], -1));
  const tasks = tasksOn(L.versions, today);
  let pick: { ch: ChannelId; ratio: number; prevSum: number; weekTarget: number } | null = null;
  for (const ch of CHANNELS) {
    const t = tasks.find((x) => x.id === ch.id);
    if (!t) continue;
    const weekTarget = targetOf(t) * prev.filter((d) => !isRest(L.days, d)).length;
    if (!weekTarget) continue;
    const prevSum = sumActivity(L.days, prev)[ch.id];
    const ratio = prevSum / weekTarget;
    if (!pick || ratio < pick.ratio) pick = { ch: ch.id, ratio, prevSum, weekTarget };
  }
  if (!pick) return null;
  const target = Math.max(Math.ceil(pick.prevSum * 1.2), Math.min(pick.weekTarget, Math.ceil(pick.prevSum * 1.5) || pick.weekTarget));
  const done = sumActivity(L.days, week.filter((d) => d <= today))[pick.ch];
  const name = CHANNELS.find((c) => c.id === pick!.ch)!.name;
  return {
    channel: pick.ch, title: `${num(target)} × ${name} diese Woche`, target, done,
    progress: Math.min(1, done / Math.max(1, target)),
    def: `Dein schwächster Kanal der Vorwoche: ${num(pick.prevSum)} von ${num(pick.weekTarget)} Soll. Ziel: 20 % mehr, höchstens das Wochensoll.`,
  };
}

export interface Award {
  id: string;
  name: string;
  detail: string;
}

export function awards(L: Ledger, today: DateStr): Award[] {
  const out: Award[] = [];
  const week = spanDates("week", addDays(today, -7));
  const work = week.filter((d) => !isRest(L.days, d) && d >= countsFrom(L.days, today));
  if (work.length >= 5 && work.every((d) => (dayPerf(L, d) ?? 0) >= STREAK_THRESHOLD)) {
    out.push({ id: "perfect-week", name: "Starke Woche", detail: "Letzte Woche jeden Arbeitstag mindestens 80 %." });
  }
  const st = streak(L, today);
  if (st >= 14) out.push({ id: "streak14", name: "Zwei Wochen Serie", detail: `${st} Tage in Folge über 80 %.` });
  return out;
}
