/**
 * Kurzansichten der Widgets in klein und mittel: ein Wert, ein Bild, wenige
 * Worte. Alle Zahlen kommen aus denselben Rechnungen wie die ganze Karte
 * (lib/domain); hier wird nur ausgewählt und geformt. Ohne Wert steht „–“,
 * nie eine Null, die wie ein Ergebnis aussieht. Die ganze Karte mit
 * Rechenweg öffnet sich beim Antippen.
 */
import type { Challenge, Level, Milestone } from "../domain/achievements";
import type { ProfileAxis, TargetRow } from "../domain/analysis";
import type { Priority } from "../domain/briefing";
import { CHANNELS, type ChannelId } from "../domain/catalog";
import type { Chain, StepKey } from "../domain/chain";
import { fmtShort, type DateStr } from "../domain/dates";
import { DASH, eur, num, pct } from "../domain/format";
import type { Forecast, PersonalRecord, Score, Scores } from "../domain/intelligence";
import type { GoalStatus, Kurs, Stand } from "../domain/lage";
import type { ActivitySum, OutcomeSum } from "../domain/performance";
import type { SmartInsight } from "../domain/smart";

/** Farbton einer Angabe; die Oberfläche setzt ihn in Theme-Farben um. */
export type Tone = "good" | "teal" | "warn" | "crit" | "gold" | "neutral";

export interface GlanceRow {
  label: string;
  /** Wert als Text, etwa „3 / 8“; leer: die Zeile steht für sich */
  value: string;
  /** Anteil für den Balken, 0 bis 1 (darüber voll); null: ohne Wert, leerer Balken; fehlt: kein Balken */
  p?: number | null;
  /** Soll bis heute als Marke auf dem Balken, 0 bis 1 */
  mark?: number;
  tone: Tone;
}

/** Ein Tag als Punkt: Stufe wie in der Jahresübersicht (0 bis 5). */
export interface GlanceDot {
  date: DateStr;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  rest: boolean;
  /** Tag liegt nach heute: leerer Rahmen */
  future: boolean;
  /** Text für Tooltip und Screenreader, etwa „85 % · 6/7“ */
  text: string;
}

export interface Glance {
  /** Hauptwert; „–“ ohne Wert; leer: kein Wert, das Bild spricht für sich */
  value: string;
  unit?: string;
  /** Ring um den Wert: Anteil 0 bis 1, null leerer Ring; fehlt: kein Ring */
  ring?: number | null;
  tone: Tone;
  /** Wenige Worte unter dem Wert */
  caption: string;
  /** Vergleich mit dem Vorzeitraum; label sagt, womit verglichen wird */
  trend?: { cur: number | null; prev: number | null; label: string };
  /** Verlauf als kleine Linie, Werte 0 bis 1, null ohne Wert */
  spark?: (number | null)[];
  /** Tage als Punkte, älteste zuerst */
  dots?: GlanceDot[];
  /** Zeilen der mittleren Größe, höchstens MAX_ROWS */
  rows?: GlanceRow[];
  /** Kleines Netz: Werte je Achse, 0 bis 1 */
  radar?: { labels: string[]; cur: (number | null)[]; prev: (number | null)[] };
}

export const MAX_ROWS = 4;

/** Farbe einer Erfüllung wie beim Ring im Lagebild: ab 100 % grün, ab 50 % türkis, darunter Hinweis. */
export const toneOf = (p: number | null | undefined): Tone => (p == null ? "neutral" : p >= 1 ? "good" : p >= 0.5 ? "teal" : "warn");

const STATUS_TONE: Record<GoalStatus, Tone> = { erreicht: "good", "im Plan": "teal", "hinter Plan": "warn" };
const goalFmt = (key: string, v: number) => (key === "revenue" ? eur(v) : num(v));
const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Heute: Ring der Tagesziele. Daneben die Monatsziele mit Soll-Marke, ohne Ziele Woche und Monat. */
export function lageGlance(st: Stand, k: Kurs): Glance {
  const rows: GlanceRow[] = k.rows.length
    ? k.rows.slice(0, MAX_ROWS).map((r) => ({
        label: r.label,
        value: `${goalFmt(r.key, r.actual)} / ${goalFmt(r.key, r.goal)}`,
        p: ratio(r.actual, r.goal),
        mark: k.elapsed,
        tone: STATUS_TONE[r.status],
      }))
    : [
        { label: "Woche", value: pct(st.week), p: st.week, tone: toneOf(st.week) },
        { label: "Monat", value: pct(st.month), p: st.month, tone: toneOf(st.month) },
      ];
  return {
    ...dayMain(st),
    trend: { cur: st.week, prev: st.weekPrev, label: "gegen Vorwoche" },
    rows,
  };
}

/** Ring und Zeile für den heutigen Tag, gemeinsam für Lagebild, Leistung und Tageszielerreichung. */
function dayMain(st: Stand): Pick<Glance, "value" | "ring" | "tone" | "caption"> {
  if (st.rest) return { value: DASH, ring: null, tone: "neutral", caption: "Ruhetag" };
  return {
    value: pct(st.today),
    ring: st.today,
    tone: toneOf(st.today),
    caption: st.total ? `${num(st.done)} von ${num(st.total)} Zielen` : "keine Ziele heute",
  };
}

/** Fällige Wiedervorlagen (überfällige eingeschlossen); Farbe nach dem dringendsten Fall. */
export function followupGlance(due: readonly { id: string; name: string; followUp: DateStr | "" }[], today: DateStr): Glance {
  const overdue = due.filter((c) => c.followUp < today).length;
  return {
    value: num(due.length),
    tone: overdue ? "crit" : due.length ? "warn" : "good",
    caption: !due.length ? "nichts fällig" : overdue ? `${num(overdue)} überfällig` : "heute fällig",
    rows: due.slice(0, MAX_ROWS).map((c) => ({
      label: c.name,
      value: c.followUp < today ? `seit ${fmtShort(c.followUp)}` : "heute",
      tone: c.followUp < today ? "crit" : "warn",
    })),
  };
}

/**
 * Tagesleistung im Zeitraum als Linie. value: Schnitt im Zeitraum; der Trend
 * vergleicht bis heute mit dem Vorzeitraum auf gleichem Stand.
 */
export function trendGlance(points: readonly (number | null)[], value: number | null, cmp: { cur: number | null; prev: number | null; label: string }, caption: string): Glance {
  return { value: pct(value), tone: toneOf(value), caption, trend: cmp, spark: [...points] };
}

const STEP_TONE: Record<StepKey, Tone> = { attempts: "teal", responses: "teal", appointments: "gold", clients: "gold", revenue: "gold" };

/**
 * Die Kette als Trichter: Balken im Verhältnis zur ersten Stufe, die Stufe mit
 * dem größten Potenzial als Hinweis. Hauptwert ist der Umsatz am Ende.
 */
export function chainGlance(c: Chain): Glance {
  const steps = c.steps.filter((s) => s.key !== "revenue");
  const top = Math.max(0, ...steps.map((s) => s.value ?? 0));
  const rev = c.steps.find((s) => s.key === "revenue");
  return {
    value: rev?.value == null ? DASH : eur(rev.value),
    tone: "gold",
    caption: "Umsatz im Zeitraum",
    rows: steps.slice(0, MAX_ROWS).map((s) => ({
      label: s.label,
      value: s.value == null ? DASH : num(s.value),
      p: s.value == null ? null : top > 0 ? s.value / top : 0,
      tone: c.leak === s.key ? "warn" : STEP_TONE[s.key],
    })),
  };
}

const INSIGHT_TONE: Record<SmartInsight["tone"], Tone> = { good: "good", warn: "warn", bad: "crit", info: "teal" };

/** Anzahl der Erkenntnisse, Farbe nach der wichtigsten; mittel zeigt die ersten Überschriften. */
export function insightsGlance(items: readonly SmartInsight[]): Glance {
  const watch = items.filter((i) => i.tone === "warn" || i.tone === "bad").length;
  const good = items.filter((i) => i.tone === "good").length;
  const tone: Tone = items.some((i) => i.tone === "bad") ? "crit" : watch ? "warn" : items.length ? "good" : "neutral";
  const parts = [watch ? `${num(watch)} zu beachten` : "", good ? `${num(good)} positiv` : ""].filter(Boolean);
  return {
    value: num(items.length),
    tone,
    caption: !items.length ? "noch keine" : parts.length ? parts.join(" · ") : plural(items.length, "Hinweis", "Hinweise"),
    rows: items.slice(0, MAX_ROWS).map((i) => ({ label: i.title, value: "", tone: INSIGHT_TONE[i.tone] })),
  };
}

/** Erfolgsserie als Zahl, die letzten Tage als Punkte. */
export function heatGlance(streak: number, dots: readonly GlanceDot[]): Glance {
  return {
    value: num(streak),
    unit: plural(streak, "Tag", "Tage"),
    tone: streak ? "gold" : "neutral",
    caption: "Erfolgsserie",
    dots: [...dots],
  };
}

/** Leistung: heute als Ring, daneben Woche, Monat, Serie und Bestleistung, ohne ausgeblendete Kennzahlen. */
export function kpisGlance(st: Stand, bestPct: number | null, hidden: ReadonlySet<string>): Glance {
  const rows: GlanceRow[] = [];
  if (!hidden.has("perf-week")) rows.push({ label: "Woche", value: pct(st.week), p: st.week, tone: toneOf(st.week) });
  if (!hidden.has("perf-month")) rows.push({ label: "Monat", value: pct(st.month), p: st.month, tone: toneOf(st.month) });
  if (!hidden.has("streak")) rows.push({ label: "Erfolgsserie", value: `${num(st.streak)} ${plural(st.streak, "Tag", "Tage")}`, tone: st.streak ? "gold" : "neutral" });
  if (!hidden.has("best")) rows.push({ label: "Bestleistung", value: pct(bestPct), tone: bestPct == null ? "neutral" : "gold" });
  return { ...dayMain(st), trend: { cur: st.week, prev: st.weekPrev, label: "gegen Vorwoche" }, rows: rows.slice(0, MAX_ROWS) };
}

/** Briefing: Zahl der Prioritäten, mittel nennt sie der Reihe nach. */
export function briefingGlance(priorities: readonly Priority[]): Glance {
  const n = priorities.length;
  return {
    value: num(n),
    tone: n ? "gold" : "good",
    caption: n ? plural(n, "Priorität heute", "Prioritäten heute") : "alles erledigt",
    rows: priorities.slice(0, 3).map((x, i) => ({ label: `${i + 1}. ${x.title}`, value: "", tone: i === 0 ? "gold" : "teal" })),
  };
}

const scoreRow = (label: string, s: Score): GlanceRow => ({
  label,
  value: s.value == null ? DASH : `${num(s.value)} / 100`,
  p: s.value == null ? null : s.value / 100,
  tone: "teal",
});

/** Performance-Score als Ring (0 bis 100), die vier Teile als Balken. */
export function scoresGlance(sc: Scores): Glance {
  const v = sc.performance.value;
  return {
    value: v == null ? DASH : num(v),
    ring: v == null ? null : v / 100,
    tone: v == null ? "neutral" : "gold",
    caption: "Performance-Score",
    rows: [scoreRow("Business", sc.business), scoreRow("Personal", sc.personal), scoreRow("Disziplin", sc.discipline), scoreRow("Konsistenz", sc.consistency)],
  };
}

/** Kontaktversuche gesamt; Balken je Kanal im Verhältnis zum stärksten Kanal. */
export function activityGlance(act: ActivitySum, cmp: { cur: ActivitySum; prev: ActivitySum; label: string }, hidden: ReadonlySet<string>): Glance {
  const ch = CHANNELS.filter((c) => !hidden.has(c.id));
  const top = Math.max(0, ...ch.map((c) => act[c.id as ChannelId]));
  return {
    value: num(act.total),
    tone: "teal",
    caption: "Kontaktversuche",
    trend: { cur: cmp.cur.total, prev: cmp.prev.total, label: cmp.label },
    rows: ch.map((c) => ({ label: c.name, value: num(act[c.id]), p: top > 0 ? act[c.id] / top : 0, tone: "teal" })),
  };
}

/** Ergebnisse: Umsatz vorn (ohne Umsatz die Termine), darunter die übrigen Zahlen. */
export function resultsGlance(out: OutcomeSum, cmp: { cur: OutcomeSum; prev: OutcomeSum; label: string }, due: number, hidden: ReadonlySet<string>): Glance {
  const all: { id: string; label: string; value: string }[] = [
    { id: "appointments", label: "Termine", value: num(out.appointments) },
    { id: "clients", label: "Mandanten", value: num(out.clients) },
    { id: "partners", label: "Partner", value: num(out.partners) },
    { id: "followups", label: "Follow-ups", value: num(due) },
  ];
  const byRevenue = !hidden.has("revenue");
  const rows = all.filter((r) => !hidden.has(r.id) && (byRevenue || r.id !== "appointments"));
  return {
    value: byRevenue ? eur(out.revenue) : num(out.appointments),
    tone: "gold",
    caption: byRevenue ? "Umsatz" : "Termine",
    trend: byRevenue
      ? { cur: cmp.cur.revenue, prev: cmp.prev.revenue, label: cmp.label }
      : { cur: cmp.cur.appointments, prev: cmp.prev.appointments, label: cmp.label },
    rows: rows.slice(0, MAX_ROWS).map((r) => ({ label: r.label, value: r.value, tone: "gold" })),
  };
}

/** Tageszielerreichung: Ring für heute, Balken für Input, Personal und Output. */
export function todayGlance(st: Stand, areas: { input: number | null; personal: number | null; output: number | null }): Glance {
  return {
    ...dayMain(st),
    rows: [
      { label: "Input", value: pct(areas.input), p: areas.input, tone: "teal" },
      { label: "Personal", value: pct(areas.personal), p: areas.personal, tone: "teal" },
      { label: "Output", value: pct(areas.output), p: areas.output, tone: "gold" },
    ],
  };
}

/** Wie viele Monatsziele beim jetzigen Tempo erreicht werden; je Ziel Hochrechnung gegen Ziel. */
export function forecastGlance(f: readonly Forecast[]): Glance {
  const on = f.filter((x) => x.onTrack).length;
  return {
    value: f.length ? `${num(on)}/${num(f.length)}` : DASH,
    ring: f.length ? on / f.length : null,
    tone: !f.length ? "neutral" : on === f.length ? "good" : on ? "teal" : "warn",
    caption: f.length ? "auf Kurs" : "keine Monatsziele",
    rows: f.slice(0, MAX_ROWS).map((x) => ({
      label: x.label,
      value: `${goalFmt(x.key, Math.round(x.projected))} / ${goalFmt(x.key, x.goal)}`,
      p: ratio(x.projected, x.goal),
      tone: x.onTrack ? "good" : "warn",
    })),
  };
}

/** Der erste Rekord als Hauptwert; die Zeilen listen die weiteren, ohne ihn zu wiederholen. */
export function recordsGlance(rec: readonly PersonalRecord[]): Glance {
  const top = rec[0];
  return {
    value: top ? top.value : DASH,
    tone: top ? "gold" : "neutral",
    caption: top ? top.label : "noch keine Rekorde",
    rows: rec.slice(1, 1 + MAX_ROWS).map((r) => ({ label: r.label, value: r.value, tone: "gold" })),
  };
}

/**
 * Soll-Ist: wie viele Aufgaben ihr Soll im Zeitraum erreicht haben. Mittel
 * zeigt die mit dem kleinsten Anteil zuerst, dort fehlt am meisten.
 */
export function targetsGlance(rows: readonly TargetRow[]): Glance {
  const tracked = rows.filter((r) => r.target > 0);
  const met = tracked.filter((r) => r.actual >= r.target).length;
  const byGap = [...tracked].sort((a, b) => a.actual / a.target - b.actual / b.target);
  return {
    value: tracked.length ? `${num(met)}/${num(tracked.length)}` : DASH,
    ring: tracked.length ? met / tracked.length : null,
    tone: tracked.length ? toneOf(met / tracked.length) : "neutral",
    caption: tracked.length ? "Aufgaben im Soll" : "noch kein Soll",
    rows: byGap.slice(0, MAX_ROWS).map((r) => ({
      label: r.name,
      value: `${num(r.actual)} / ${num(r.target)}`,
      p: r.actual / r.target,
      tone: toneOf(r.actual / r.target),
    })),
  };
}

/** Leistungsbereiche als kleines Netz, Zeitraum gegen Vorzeitraum; mittel mit den Werten je Bereich. */
export function radarGlance(axes: readonly ProfileAxis[]): Glance {
  const any = axes.some((a) => a.cur != null);
  return {
    value: "",
    tone: any ? "teal" : "neutral",
    caption: any ? "gegen Vorzeitraum" : "noch keine Daten",
    radar: { labels: axes.map((a) => a.label), cur: axes.map((a) => a.cur), prev: axes.map((a) => a.prev) },
    rows: axes.slice(0, MAX_ROWS).map((a) => ({ label: a.label, value: pct(a.cur), p: a.cur, tone: toneOf(a.cur) })),
  };
}

/** Stufe mit Fortschritt zur nächsten; mittel mit Wochen-Challenge und Meilensteinen. */
export function achievementsGlance(lv: Level, ch: Challenge | null, ms: readonly Milestone[]): Glance {
  const done = ms.filter((m) => m.done).length;
  const rows: GlanceRow[] = [];
  if (ch) rows.push({ label: ch.title, value: `${num(ch.done)} / ${num(ch.target)}`, p: ch.progress, tone: "teal" });
  rows.push({ label: "Meilensteine", value: `${num(done)} / ${num(ms.length)}`, p: ratio(done, ms.length), tone: "gold" });
  if (lv.next) rows.push({ label: `Bis „${lv.next.name}“`, value: `${num(lv.points)} / ${num(lv.next.at)}`, p: lv.progress, tone: "gold" });
  return {
    value: num(lv.index + 1),
    ring: lv.next ? lv.progress : 1,
    tone: "gold",
    caption: `Stufe · ${lv.name}`,
    rows,
  };
}
