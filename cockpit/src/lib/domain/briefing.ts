/**
 * Tagesbriefing und Berichte. Baut nur auf intelligence.ts und den eigenen
 * Daten auf; jede Aussage enthält die Zahlen, aus denen sie folgt.
 */
import { CHANNELS } from "./catalog";
import { dueFollowUps, overdueFollowUps, todayList, todayReason, type Contact } from "./contacts";
import { addDays, fmtShort, monthKey, parseDate, range, MONTHS, type DateStr } from "./dates";
import { eur, num, pct } from "./format";
import {
  channelSuccess, forecastMonth, negativeTrends, records, scores, type Forecast, type PersonalRecord, type Scores,
} from "./intelligence";
import { countOf, dayPerf, isRest, perfOver, sumActivity, sumOutcome, type Ledger } from "./performance";
import { monthDates, prevDates, spanDates } from "./periods";
import { quotas, type Goals } from "./quotas";
import { CATEGORIES, CATEGORY_ORDER, type CategoryId } from "./catalog";
import { targetOf, tasksOn } from "./tasks";

export interface Priority {
  id: string;
  title: string;
  why: string;
  /** Wohin die Handlung führt */
  href: string;
  score: number;
}

export interface Briefing {
  date: DateStr;
  priorities: Priority[];
  openTasks: { id: string; name: string; left: number; unit: string }[];
  followUps: Contact[];
  overdue: number;
  keyContacts: { c: Contact; reason: string }[];
  goals: Forecast[];
  perfToday: number | null;
  perfWeek: number | null;
  scores: Scores;
  recommendations: string[];
}

export function briefing(L: Ledger, contacts: readonly Contact[], goals: Goals, today: DateStr): Briefing {
  const tasks = tasksOn(L.versions, today);
  const rest = isRest(L.days, today);
  const openTasks = rest ? [] : tasks
    .map((t) => ({ t, left: targetOf(t) - countOf(L.days, today, t.id) }))
    .filter((x) => x.left > 0)
    .map(({ t, left }) => ({ id: t.id, name: t.name, left, unit: t.kind === "check" ? "" : `noch ${num(left)}` }));
  const due = dueFollowUps(contacts, today);
  const overdue = overdueFollowUps(contacts, today).length;
  const forecast = forecastMonth(L, goals, today);
  const trends = negativeTrends(L, today);
  const sc = scores(L, goals, today);
  const key = todayList(contacts, today, 5).map((c) => ({ c, reason: todayReason(c, today) || reasonOf(c) }));

  const cand: Priority[] = [];
  if (overdue) {
    const names = due.filter((c) => c.followUp < today).slice(0, 3).map((c) => c.name).join(", ");
    cand.push({ id: "overdue", title: `${overdue} überfällige Wiedervorlage${overdue === 1 ? "" : "n"} erledigen`, why: names, href: "/cockpit/npl", score: 100 + overdue });
  } else if (due.length) {
    cand.push({ id: "due", title: `${due.length} Wiedervorlage${due.length === 1 ? "" : "n"} von heute`, why: due.slice(0, 3).map((c) => c.name).join(", "), href: "/cockpit/npl", score: 80 });
  }
  const business = openTasks.filter((o) => tasks.find((t) => t.id === o.id && t.kind === "count" && t.category === "business"));
  const biggest = business.sort((a, b) => b.left - a.left)[0];
  if (biggest) {
    const t = tasks.find((x) => x.id === biggest.id)!;
    cand.push({ id: `task-${t.id}`, title: `${num(biggest.left)} × ${t.name}`, why: `bis zum Tagesziel von ${num(targetOf(t))}`, href: "/cockpit/tag", score: 70 + Math.min(20, biggest.left) });
  }
  const behind = forecast.filter((f) => !f.onTrack).sort((a, b) => b.perDayNeeded / b.goal - a.perDayNeeded / a.goal)[0];
  if (behind) {
    const fmt = behind.key === "revenue" ? eur : num;
    cand.push({ id: `goal-${behind.key}`, title: `${behind.label}: Tempo erhöhen`, why: `${fmt(behind.actual)} von ${fmt(behind.goal)}; nötig ${fmt(Math.ceil(behind.perDayNeeded * 10) / 10)} pro Tag bis Monatsende`, href: "/cockpit/ziele", score: 65 });
  }
  const top = key.find((k) => k.c.potential !== "offen" && (k.c.priority === "hoch" || k.c.topClient || k.c.topPartner));
  if (top) cand.push({ id: `contact-${top.c.id}`, title: `${top.c.name} kontaktieren`, why: top.reason, href: "/cockpit/npl", score: 60 });
  if (trends[0]) cand.push({ id: `trend-${trends[0].id}`, title: "Rückgang auffangen", why: trends[0].text, href: "/cockpit/auswertung", score: 55 });
  const personal = openTasks.filter((o) => tasks.find((t) => t.id === o.id && t.area === "personal"));
  if (personal.length) cand.push({ id: "personal", title: `${personal.length} persönliche Aufgabe${personal.length === 1 ? "" : "n"}`, why: personal.map((p) => p.name).join(", "), href: "/cockpit/tag", score: 40 });

  const recommendations: string[] = [];
  const best = channelSuccess(L, today).filter((c) => c.per100 != null);
  if (best.length >= 2 && (best[0].per100 ?? 0) > (best[best.length - 1].per100 ?? 0) * 1.5) {
    recommendations.push(`${best[0].name} bringt dir die meisten Termine: ${num(Math.round((best[0].per100 ?? 0) * 10) / 10)} je 100 Versuche, ${best[best.length - 1].name} nur ${num(Math.round((best[best.length - 1].per100 ?? 0) * 10) / 10)}. Verlagere Zeit dorthin.`);
  }
  for (const t of trends.slice(0, 2)) recommendations.push(t.text);
  if (sc.consistency.value != null && sc.consistency.value < 50) recommendations.push(`Deine Tage schwanken stark (Konsistenz ${sc.consistency.value}). Ein festes Mindestprogramm pro Tag stabilisiert die Woche.`);
  if (!Object.keys(goals).length) recommendations.push("Setze Monatsziele, dann rechnet das Cockpit Prognose und nötiges Tempo für dich.");

  return {
    date: today,
    priorities: cand.sort((a, b) => b.score - a.score).slice(0, 3),
    openTasks,
    followUps: due.slice(0, 6),
    overdue,
    keyContacts: key,
    goals: forecast,
    perfToday: rest ? null : dayPerf(L, today),
    perfWeek: perfOver(L, spanDates("week", today), today)?.pct ?? null,
    scores: sc,
    recommendations: recommendations.slice(0, 4),
  };
}

function reasonOf(c: Contact): string {
  if (c.topClient) return "Top-Mandant";
  if (c.topPartner) return "Top-Vertriebspartner";
  if (!c.lastContact) return "noch nie kontaktiert";
  return `zuletzt ${fmtShort(c.lastContact)}`;
}

// ---------- Berichte ----------

export type ReportKind = "week" | "month";

export interface ReportLine {
  label: string;
  cur: string;
  prev: string;
  change: number | null;
}

export interface Report {
  kind: ReportKind;
  title: string;
  range: string;
  dates: DateStr[];
  lines: ReportLine[];
  strengths: string[];
  weaknesses: string[];
  potential: string[];
  records: PersonalRecord[];
  /** Tage mit Daten im Zeitraum */
  days: number;
}

const change = (c: number, p: number) => (p > 0 ? (c - p) / p : null);

/** Bericht über eine Woche (Montag als Anker) oder einen Monat ("YYYY-MM"). */
export function report(L: Ledger, contacts: readonly Contact[], goals: Goals, kind: ReportKind, anchor: DateStr, today: DateStr): Report {
  let dates: DateStr[];
  let title: string;
  if (kind === "week") {
    dates = spanDates("week", anchor);
    title = `Wochenbericht KW ${isoWeekNo(dates[0])}`;
  } else {
    const dt = parseDate(anchor);
    dates = monthDates(dt.getFullYear(), dt.getMonth());
    title = `Monatsbericht ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
  }
  const until = dates.filter((d) => d <= today);
  const prev = prevDates(dates).slice(0, until.length);
  const pc = perfOver(L, until, today);
  const pp = perfOver(L, prev, today);
  const ac = sumActivity(L.days, until);
  const ap = sumActivity(L.days, prev);
  const oc = sumOutcome(L.days, until);
  const op = sumOutcome(L.days, prev);
  const lines: ReportLine[] = [
    { label: "Tagesleistung im Schnitt", cur: pct(pc?.pct), prev: pct(pp?.pct), change: pc && pp ? change(pc.pct, pp.pct) : null },
    ...CHANNELS.map((ch) => ({ label: ch.name, cur: num(ac[ch.id]), prev: num(ap[ch.id]), change: change(ac[ch.id], ap[ch.id]) })),
    { label: "Termine", cur: num(oc.appointments), prev: num(op.appointments), change: change(oc.appointments, op.appointments) },
    { label: "Mandanten", cur: num(oc.clients), prev: num(op.clients), change: change(oc.clients, op.clients) },
    { label: "Vertriebspartner", cur: num(oc.partners), prev: num(op.partners), change: change(oc.partners, op.partners) },
    { label: "Umsatz", cur: eur(oc.revenue), prev: eur(op.revenue), change: change(oc.revenue, op.revenue) },
  ];

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const potential: string[] = [];
  const cat = (k: CategoryId) => perfOver(L, until, today, (t) => t.category === k);
  for (const k of CATEGORY_ORDER) {
    const v = cat(k);
    if (!v || v.days < 2) continue;
    if (v.pct >= 0.8) strengths.push(`${CATEGORIES[k].name}: ${pct(v.pct)} Erfüllung an ${v.days} Tagen.`);
    else if (v.pct < 0.5) weaknesses.push(`${CATEGORIES[k].name}: nur ${pct(v.pct)} Erfüllung an ${v.days} Tagen.`);
  }
  for (const l of lines) {
    if (l.change == null || l.label === "Tagesleistung im Schnitt") continue;
    if (l.change >= 0.2) strengths.push(`${l.label}: ${l.cur} statt ${l.prev} im Vorzeitraum (+${pct(l.change)}).`);
    else if (l.change <= -0.2) weaknesses.push(`${l.label}: ${l.cur} statt ${l.prev} im Vorzeitraum (${pct(l.change)}).`);
  }
  if (kind === "month") {
    const dt = parseDate(anchor);
    const g = goals[monthKey(dt.getFullYear(), dt.getMonth())];
    if (g) {
      const pairs: [string, number, number, (v: number) => string][] = [
        ["Termine", oc.appointments, g.appointments, num], ["Mandanten", oc.clients, g.clients, num],
        ["Vertriebspartner", oc.partners, g.partners, num], ["Umsatz", oc.revenue, g.revenue, eur],
      ];
      for (const [label, v, goal, f] of pairs) {
        if (goal <= 0) continue;
        if (v >= goal) strengths.push(`Ziel ${label} erreicht: ${f(v)} von ${f(goal)}.`);
        else if (dates[dates.length - 1] <= today) weaknesses.push(`Ziel ${label} verfehlt: ${f(v)} von ${f(goal)}.`);
      }
    }
  }
  const q = quotas(L.days, contacts, until);
  if (q.terminierung.v != null && q.terminierung.v > 0) {
    const extra = Math.max(10, Math.round(ac.total * 0.2));
    potential.push(`Mit deiner Terminierungsquote von ${pct(q.terminierung.v)} (${num(q.terminierung.a)} Termine aus ${num(q.terminierung.b ?? 0)} Versuchen) bringen ${num(extra)} Kontaktversuche mehr rechnerisch ${num(Math.round(extra * q.terminierung.v * 10) / 10)} zusätzliche Termine.`);
  }
  const best = channelSuccess(L, dates[dates.length - 1] < today ? dates[dates.length - 1] : today).filter((c) => c.per100 != null);
  if (best.length) potential.push(`Stärkster Kanal der letzten 90 Tage: ${best[0].name} mit ${num(Math.round((best[0].per100 ?? 0) * 10) / 10)} Terminen je 100 Versuche.`);
  const od = overdueFollowUps(contacts, today).length;
  if (od) potential.push(`${num(od)} überfällige Wiedervorlagen warten. Jede davon ist ein schon warmer Kontakt.`);
  const restDays = until.filter((d) => isRest(L.days, d)).length;
  const recs = records(L, today).filter((r) => r.date >= dates[0] && r.date <= dates[dates.length - 1]);
  return {
    kind, title,
    range: `${fmtShort(dates[0])} – ${fmtShort(dates[dates.length - 1])}${restDays ? ` · ${restDays} Ruhetag${restDays === 1 ? "" : "e"}` : ""}`,
    dates, lines,
    strengths: strengths.slice(0, 5),
    weaknesses: weaknesses.slice(0, 5),
    potential: potential.slice(0, 4),
    records: recs,
    days: pc?.days ?? 0,
  };
}

function isoWeekNo(mondayDate: DateStr): number {
  const d = parseDate(addDays(mondayDate, 3));
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

/** CSV mit Semikolon und BOM, damit Excel Umlaute und Spalten richtig liest. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    const s = String(v);
    // Text, der mit = + - @ beginnt, würde Excel als Formel ausführen.
    const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}

/** Tageswerte als CSV-Zeilen für einen Zeitraum. */
export function daysCsv(L: Ledger, dates: DateStr[]): (string | number)[][] {
  const head = ["Datum", "Tagesleistung %", ...CHANNELS.map((c) => c.name), "Termine", "Mandanten", "Vertriebspartner", "Umsatz €", "Ruhetag"];
  const rows = dates.map((d) => {
    const a = sumActivity(L.days, [d]);
    const o = sumOutcome(L.days, [d]);
    const p = isRest(L.days, d) ? null : dayPerf(L, d);
    return [d, p == null ? "" : Math.round(p * 100), ...CHANNELS.map((c) => a[c.id]), o.appointments, o.clients, o.partners, o.revenue, isRest(L.days, d) ? "ja" : ""];
  });
  return [head, ...rows];
}

export { range };
