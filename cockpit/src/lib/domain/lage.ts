/**
 * Lagebild: die vier Fragen in fünf Sekunden.
 * - Stand: Erfüllung der Tagesziele heute, in der Woche und im Monat.
 * - Kurs: Monatsziele, Ist gegen das anteilige Soll bis heute.
 * - Lücke: größter Rückstand einer Aufgabe gegen ihr Soll im Zeitraum.
 * Alles direkt gemessen. Hochrechnungen und Euro-Potenziale stehen in smart.ts
 * und sind dort als Vermutung gekennzeichnet.
 */
import { targetRows } from "./analysis";
import { daysInMonth, monthKey, parseDate, type DateStr } from "./dates";
import type { Insight } from "./insights";
import { GOAL_LABELS, type GoalKey } from "./intelligence";
import { dayDone, dayGoalCount, firstDay, isRest, perfOver, shownDayPerf, streak, sumOutcome, type Ledger } from "./performance";
import { monthDates, prevDates, spanDates } from "./periods";
import type { Goals } from "./quotas";
import type { SmartInsight } from "./smart";

export interface Stand {
  /** Erfüllung heute; null an Ruhetagen und ohne Aufgaben */
  today: number | null;
  done: number;
  total: number;
  rest: boolean;
  week: number | null;
  weekPrev: number | null;
  month: number | null;
  monthPrev: number | null;
  streak: number;
  /** Gibt es schon einen Eintrag? Sonst steht „–“ statt 0 %. */
  started: boolean;
}

export function stand(L: Ledger, today: DateStr): Stand {
  const dt = parseDate(today);
  const y = dt.getFullYear();
  const m = dt.getMonth();
  const wk = spanDates("week", today);
  const pm = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 };
  return {
    today: shownDayPerf(L, today, today),
    done: dayDone(L, today),
    total: dayGoalCount(L, today),
    rest: isRest(L.days, today),
    week: perfOver(L, wk, today)?.pct ?? null,
    weekPrev: perfOver(L, prevDates(wk), today)?.pct ?? null,
    month: perfOver(L, monthDates(y, m), today)?.pct ?? null,
    monthPrev: perfOver(L, monthDates(pm.y, pm.m), today)?.pct ?? null,
    streak: streak(L, today),
    started: firstDay(L.days) != null,
  };
}

export type GoalStatus = "erreicht" | "im Plan" | "hinter Plan";

export interface KursRow {
  key: GoalKey;
  label: string;
  actual: number;
  goal: number;
  /** Anteiliges Soll bis einschließlich heute: Ziel × Tag ÷ Tage im Monat */
  due: number;
  status: GoalStatus;
}

export interface Kurs {
  rows: KursRow[];
  /** Anteil des Monats bis einschließlich heute */
  elapsed: number;
  day: number;
  days: number;
}

/**
 * Monatsziele gegen das anteilige Soll bis heute. „Im Plan“ heißt: mindestens
 * so viel erreicht, wie bei gleichmäßiger Verteilung bis heute fällig wäre.
 */
export function kurs(L: Ledger, goals: Goals, today: DateStr): Kurs {
  const dt = parseDate(today);
  const y = dt.getFullYear();
  const m = dt.getMonth();
  const days = daysInMonth(y, m);
  const day = dt.getDate();
  const goal = goals[monthKey(y, m)];
  const so = sumOutcome(L.days, monthDates(y, m).filter((d) => d <= today));
  const rows: KursRow[] = !goal ? [] : (Object.keys(GOAL_LABELS) as GoalKey[]).filter((k) => goal[k] > 0).map((k) => {
    const actual = so[k];
    const due = (goal[k] * day) / days;
    const status: GoalStatus = actual >= goal[k] ? "erreicht" : actual >= due - 1e-9 ? "im Plan" : "hinter Plan";
    return { key: k, label: GOAL_LABELS[k], actual, goal: goal[k], due, status };
  });
  return { rows, elapsed: day / days, day, days };
}

export interface Gap {
  id: string;
  name: string;
  actual: number;
  target: number;
  missing: number;
}

/**
 * Größter Rückstand gegen das Soll im Zeitraum, gemessen am Anteil des
 * erreichten Solls (bei Gleichstand die größere Menge). tracked: Aufgaben mit
 * Soll im Zeitraum; 0 heißt, es gibt noch nichts zu vergleichen.
 */
export function gapIn(L: Ledger, dates: readonly DateStr[], today: DateStr): { gap: Gap | null; tracked: number } {
  const rows = targetRows(L, dates, today).filter((r) => r.target > 0);
  const behind = rows.filter((r) => r.actual < r.target)
    .sort((a, b) => a.actual / a.target - b.actual / b.target || b.target - b.actual - (a.target - a.actual));
  const r = behind[0];
  return { gap: r ? { id: r.id, name: r.name, actual: r.actual, target: r.target, missing: r.target - r.actual } : null, tracked: rows.length };
}

const HINT_TITLE: Record<Insight["topic"], string> = {
  task: "Tagesziel", followup: "Wiedervorlagen", quota: "Terminierungsquote", channel: "Bester Kanal", streak: "Erfolgsserie", npl: "Namensliste",
};

/** Einfache Hinweise im Format der Erkenntnisse (alle direkt gezählt, also Beleg). */
export function hintInsights(list: readonly Insight[]): SmartInsight[] {
  return list.map((h, i) => ({
    id: `hint-${h.topic}-${i}`, kind: "hint", tone: h.kind === "ok" ? "good" : h.kind === "warn" ? "warn" : "info",
    title: HINT_TITLE[h.topic], text: h.text, evidence: "beleg",
    basis: "Direkt aus deinen Zählern und der Namensliste.", href: h.href, weight: 0,
  }));
}

/**
 * Erkenntnisse und einfache Beobachtungen zusammenführen. Eine Beobachtung
 * entfällt, wenn eine Erkenntnis dasselbe Thema schon genauer behandelt.
 */
export function withHints(insights: readonly SmartInsight[], hints: readonly Insight[]): SmartInsight[] {
  const ids = insights.map((i) => i.id);
  const covered = (t: Insight["topic"]) =>
    (t === "channel" && ids.some((id) => id.startsWith("strength-channel") || id === "potential-channel")) ||
    (t === "quota" && ids.some((id) => id === "potential-appointments" || id === "potential-responses"));
  return [...insights, ...hintInsights(hints.filter((h) => h.type === "fact" && !covered(h.topic)))];
}
