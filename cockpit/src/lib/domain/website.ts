/**
 * Website-Statistik: Rechnungen für die Seite „Website“ im Cockpit.
 *
 * Die Zahlen kommen als Tagessummen vom Worker der Website (worker/statistik.js
 * im Hauptordner, Cloudflare D1): Seitenaufrufe, Besuche von außen, Quellen,
 * Kampagnen, Geräte, Länder, Schritte im Funnel und Anfragen. Es gibt keine
 * Kennungen und damit keine Wege einzelner Personen. Ein Trichter ist deshalb
 * eine Folge von Summen: wie oft jeder Schritt im Zeitraum erreicht wurde.
 */
import { addDays, daysBetween, fmtShort, MON3, MONTHS, parseDate, weekdayIndex, ymd, daysInMonth, type DateStr } from "./dates";

export const KINDS = ["view", "entry", "source", "campaign", "device", "country", "event", "lead_campaign"] as const;
export type Kind = (typeof KINDS)[number];

/** Tageswerte: Seitenaufrufe (v), Besuche (e), Anfragen (l), Kalender geöffnet (k) */
export interface DayStat {
  v: number;
  e: number;
  l: number;
  k: number;
}

export interface WebsiteData {
  from: DateStr;
  to: DateStr;
  /** Ab hier reichen die Tageswerte (Vorzeitraum für den Vergleich) */
  since: DateStr;
  /** Erster gezählte Tag überhaupt; null, solange noch nichts gezählt wurde */
  first: DateStr | null;
  days: Record<DateStr, DayStat>;
  /** Summen im Zeitraum from bis to, je Art und Wert */
  totals: Partial<Record<Kind, Record<string, number>>>;
}

export interface WebsiteQuery {
  from: DateStr;
  to: DateStr;
  since?: DateStr;
}

export const ZERO: DayStat = { v: 0, e: 0, l: 0, k: 0 };

const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);

// ---------- Zeiträume ----------

export type SpanId = "7" | "30" | "90" | "364";
export const SPANS: { v: SpanId; name: string; days: number }[] = [
  { v: "7", name: "7 Tage", days: 7 },
  { v: "30", name: "30 Tage", days: 30 },
  { v: "90", name: "90 Tage", days: 90 },
  // 52 volle Wochen, damit der Verlauf in ganzen Wochen aufgeht.
  { v: "364", name: "12 Monate", days: 364 },
];

/** Zeitraum bis heute und der gleich lange Vorzeitraum davor */
export function periodFor(span: SpanId, today: DateStr): { from: DateStr; to: DateStr; since: DateStr; days: number } {
  const days = (SPANS.find((s) => s.v === span) ?? SPANS[1]).days;
  const from = addDays(today, -(days - 1));
  return { from, to: today, since: addDays(from, -days), days };
}

export function sumDays(days: Record<DateStr, DayStat>, from: DateStr, to: DateStr): DayStat {
  const s = { ...ZERO };
  for (const [d, x] of Object.entries(days)) {
    if (d < from || d > to) continue;
    s.v += x.v;
    s.e += x.e;
    s.l += x.l;
    s.k += x.k;
  }
  return s;
}

// ---------- Kennzahlen ----------

export interface WebsiteKpis {
  cur: DayStat;
  /** Vorzeitraum; null, wenn er nicht vollständig gezählt wurde */
  prev: DayStat | null;
  /** Anfragen je Besuch; null ohne Besuche */
  quote: number | null;
  prevQuote: number | null;
  /** Gezählt erst ab diesem Tag, wenn das mitten im Zeitraum war */
  countedFrom: DateStr | null;
}

export function websiteKpis(data: WebsiteData): WebsiteKpis {
  const cur = sumDays(data.days, data.from, data.to);
  // Vergleichen nur, wenn der ganze Vorzeitraum schon gezählt wurde.
  const comparable = data.first != null && data.first <= data.since;
  const prev = comparable ? sumDays(data.days, data.since, addDays(data.from, -1)) : null;
  return {
    cur,
    prev,
    quote: ratio(cur.l, cur.e),
    prevQuote: prev ? ratio(prev.l, prev.e) : null,
    countedFrom: data.first != null && data.first > data.from ? data.first : null,
  };
}

// ---------- Verlauf ----------

export type Metric = "e" | "v" | "l";
export const METRICS: { v: Metric; name: string; one: string; many: string }[] = [
  { v: "e", name: "Besuche", one: "Besuch", many: "Besuche" },
  { v: "v", name: "Seitenaufrufe", one: "Seitenaufruf", many: "Seitenaufrufe" },
  { v: "l", name: "Anfragen", one: "Anfrage", many: "Anfragen" },
];

/** „1 Besuch“, „12 Besuche“ */
export function countText(n: number, metric: Metric): string {
  const m = METRICS.find((x) => x.v === metric)!;
  return `${n.toLocaleString("de-DE")} ${n === 1 ? m.one : m.many}`;
}

export interface SeriesPoint {
  /** Beschriftung auf der Achse */
  k: string;
  /** Erster Tag des Punkts */
  start: DateStr;
  /** Ganzer Zeitraum des Punkts für den Hinweis, z. B. „30. Nov – 6. Dez“ */
  range: string;
  /** Zeitraum des Vergleichspunkts; null, wenn er vor dem Vorzeitraum läge */
  prevRange: string | null;
  cur: DayStat | null;
  prev: DayStat | null;
}

/**
 * Punkte des Verlaufs: bis 90 Tage je Tag, darüber je Woche (rückwärts ab
 * heute in vollen Wochen). Der Vorzeitraum liegt an gleicher Stelle daneben.
 * Tage vor dem ersten Zählen haben keinen Wert statt einer erfundenen Null.
 */
export function websiteSeries(data: WebsiteData): { points: SeriesPoint[]; unit: "day" | "week" } {
  const len = daysBetween(data.from, data.to) + 1;
  const unit = len > 90 ? "week" : "day";
  const size = unit === "week" ? 7 : 1;
  const counted = (d: DateStr) => data.first != null && d >= data.first;
  // Nur ganz gezählte Abschnitte, sonst sähe die erste Woche wie ein Einbruch aus.
  const bucket = (start: DateStr): DayStat | null => (counted(start) ? sumDays(data.days, start, addDays(start, size - 1)) : null);
  const n = Math.floor(len / size);
  const span = (start: DateStr) => (size === 1 ? fmtShort(start) : `${fmtShort(start)} – ${fmtShort(addDays(start, size - 1))}`);
  const points: SeriesPoint[] = [];
  for (let i = 0; i < n; i++) {
    const start = addDays(data.to, -(n - i) * size + 1);
    const prevStart = addDays(start, -len);
    const hasPrev = prevStart >= data.since;
    points.push({
      k: fmtShort(start),
      start,
      range: span(start),
      prevRange: hasPrev ? span(prevStart) : null,
      cur: bucket(start),
      prev: hasPrev ? bucket(prevStart) : null,
    });
  }
  return { points, unit };
}

// ---------- Funnels ----------

export interface FunnelStep {
  label: string;
  value: number;
  /** Anteil an der Stufe davor; null auf der ersten Stufe oder ohne Grundlage */
  fromPrev: number | null;
  /** Anteil an der ersten Stufe */
  fromStart: number | null;
  lost: number;
}

export interface WebsiteFunnel {
  id: "termin" | "leitfaden" | "finanz-check";
  title: string;
  /** Seite, auf der der Funnel beginnt */
  page: string;
  /** Was dort passiert, in einem Satz */
  sub: string;
  steps: FunnelStep[];
  /** Stufe mit dem kleinsten Anteil, sobald davor genug Fälle waren */
  bottleneck: number | null;
  /** Was nach der Anfrage passiert, gemessen auf der Danke-Seite */
  after: { label: string; value: number; base: number; baseLabel: string; rate: number | null } | null;
}

/** Ab so vielen Fällen auf der Stufe davor nennt die Seite einen Engpass. */
export const FUNNEL_MIN = 20;

type StepDef = [label: string, kind: "view" | "event", key: string];
const FUNNEL_DEFS: {
  id: WebsiteFunnel["id"];
  title: string;
  page: string;
  sub: string;
  steps: StepDef[];
  after?: { label: string; event: string; page: string; baseLabel: string };
}[] = [
  {
    id: "termin", title: "Termin", page: "/termin/", sub: "Drei Fragen, dann in den Kalender",
    steps: [["Seite aufgerufen", "view", "/termin/"], ["Formular begonnen", "event", "termin:start"], ["Anfrage gesendet", "event", "termin:anfrage"]],
    after: { label: "Kalender geöffnet", event: "termin:kalender", page: "/termin/danke/", baseLabel: "Aufrufen der Danke-Seite" },
  },
  {
    id: "leitfaden", title: "Leitfaden", page: "/leitfaden/", sub: "Leitfaden gegen Kontaktdaten",
    steps: [["Seite aufgerufen", "view", "/leitfaden/"], ["Formular begonnen", "event", "leitfaden:start"], ["Anfrage gesendet", "event", "leitfaden:anfrage"]],
    after: { label: "Termin-Knopf geklickt", event: "danke:termin", page: "/leitfaden/danke/", baseLabel: "Aufrufen der Danke-Seite (auch nach dem Finanz-Check)" },
  },
  {
    id: "finanz-check", title: "Finanz-Check", page: "/finanz-check/", sub: "Fünf Fragen, Ergebnis, dann der Leitfaden",
    steps: [
      ["Seite aufgerufen", "view", "/finanz-check/"],
      ["Frage 1 beantwortet", "event", "finanz-check:frage1"],
      ["Frage 2 beantwortet", "event", "finanz-check:frage2"],
      ["Frage 3 beantwortet", "event", "finanz-check:frage3"],
      ["Frage 4 beantwortet", "event", "finanz-check:frage4"],
      ["Ergebnis gesehen", "event", "finanz-check:frage5"],
      ["Formular begonnen", "event", "finanz-check:start"],
      ["Anfrage gesendet", "event", "finanz-check:anfrage"],
    ],
  },
];

export function websiteFunnels(totals: WebsiteData["totals"]): WebsiteFunnel[] {
  const get = (kind: "view" | "event", key: string) => totals[kind]?.[key] ?? 0;
  return FUNNEL_DEFS.map((def) => {
    const values = def.steps.map(([, kind, key]) => get(kind, key));
    const start = values[0];
    const steps: FunnelStep[] = def.steps.map(([label], i) => {
      const prev = i > 0 ? values[i - 1] : 0;
      return {
        label,
        value: values[i],
        fromPrev: i > 0 && prev > 0 ? values[i] / prev : null,
        fromStart: start > 0 ? values[i] / start : null,
        lost: i > 0 ? Math.max(0, prev - values[i]) : 0,
      };
    });
    let bottleneck: number | null = null;
    steps.forEach((st, i) => {
      if (i === 0 || st.fromPrev == null || values[i - 1] < FUNNEL_MIN) return;
      if (bottleneck == null || st.fromPrev < (steps[bottleneck].fromPrev ?? 1)) bottleneck = i;
    });
    const after = def.after
      ? (() => {
          const value = get("event", def.after.event);
          const base = get("view", def.after.page);
          return { label: def.after.label, value, base, baseLabel: def.after.baseLabel, rate: ratio(value, base) };
        })()
      : null;
    return { id: def.id, title: def.title, page: def.page, sub: def.sub, steps, bottleneck, after };
  });
}

// ---------- Tabellen ----------

const SOURCE_NAMES: Record<string, string> = {
  direkt: "Direkt oder unbekannt", google: "Google", "google-ads": "Google Ads", bing: "Bing", duckduckgo: "DuckDuckGo",
  ecosia: "Ecosia", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn",
  whatsapp: "WhatsApp", x: "X (Twitter)", threads: "Threads", pinterest: "Pinterest", spotify: "Spotify", gmail: "Gmail",
};
export const sourceName = (key: string): string => SOURCE_NAMES[key] ?? key;

const PAGE_NAMES: Record<string, string> = {
  "/": "Startseite", "/termin/": "Termin", "/termin/danke/": "Termin: Danke-Seite", "/leitfaden/": "Leitfaden",
  "/leitfaden/danke/": "Leitfaden: Danke-Seite", "/finanz-check/": "Finanz-Check", "/impressum/": "Impressum",
  "/datenschutz/": "Datenschutz",
};
export const pageName = (path: string): string => PAGE_NAMES[path] ?? path;

const DEVICE_NAMES: Record<string, string> = { mobil: "Handy", tablet: "Tablet", desktop: "Computer" };
export const deviceName = (key: string): string => DEVICE_NAMES[key] ?? key;

let regions: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  try {
    regions ??= new Intl.DisplayNames(["de"], { type: "region" });
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

export interface ShareRow {
  key: string;
  label: string;
  value: number;
  /** Anteil an allen Werten dieser Art */
  share: number | null;
}

/** Größte zuerst, ab limit als Rest zusammengefasst */
export function shares(map: Record<string, number> | undefined, label: (k: string) => string, limit = 8): { rows: ShareRow[]; rest: number; total: number } {
  const all = Object.entries(map ?? {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = all.reduce((s, [, n]) => s + n, 0);
  const rows = all.slice(0, limit).map(([key, value]) => ({ key, label: label(key), value, share: ratio(value, total) }));
  const rest = all.slice(limit).reduce((s, [, n]) => s + n, 0);
  return { rows, rest, total };
}

export interface PageRow {
  path: string;
  label: string;
  views: number;
  entries: number;
}

export function pageRows(totals: WebsiteData["totals"]): PageRow[] {
  const views = totals.view ?? {};
  const entries = totals.entry ?? {};
  return [...new Set([...Object.keys(views), ...Object.keys(entries)])]
    .map((path) => ({ path, label: pageName(path), views: views[path] ?? 0, entries: entries[path] ?? 0 }))
    .sort((a, b) => b.views - a.views || a.path.localeCompare(b.path));
}

export interface CampaignRow {
  key: string;
  source: string;
  campaign: string;
  visits: number;
  leads: number;
  /** Anfragen je Besuch über diesen Link; null ohne Besuche */
  quote: number | null;
}

const part = (v: string | undefined, empty: string) => (!v || v === empty ? "–" : v);

export function campaignRows(totals: WebsiteData["totals"]): CampaignRow[] {
  const visits = totals.campaign ?? {};
  const leads = totals.lead_campaign ?? {};
  return [...new Set([...Object.keys(visits), ...Object.keys(leads)])]
    .map((key) => {
      const [s, c] = key.split("|");
      const v = visits[key] ?? 0;
      const l = leads[key] ?? 0;
      return { key, source: s === "ohne-quelle" || !s ? "–" : sourceName(s), campaign: part(c, "ohne-kampagne"), visits: v, leads: l, quote: ratio(l, v) };
    })
    .sort((a, b) => b.leads - a.leads || b.visits - a.visits || a.key.localeCompare(b.key));
}

const CLICKS: [key: string, label: string][] = [
  ["kontakt:whatsapp", "WhatsApp-Link geöffnet"],
  ["kontakt:email", "E-Mail-Link geöffnet"],
  ["video:ton", "Video mit Ton gestartet"],
];

export function clickRows(totals: WebsiteData["totals"]): { key: string; label: string; value: number }[] {
  return CLICKS.map(([key, label]) => ({ key, label, value: totals.event?.[key] ?? 0 }));
}

/** Anfragen je Formular im Zeitraum */
export function leadsByForm(totals: WebsiteData["totals"]): { termin: number; leitfaden: number; "finanz-check": number } {
  const e = totals.event ?? {};
  return { termin: e["termin:anfrage"] ?? 0, leitfaden: e["leitfaden:anfrage"] ?? 0, "finanz-check": e["finanz-check:anfrage"] ?? 0 };
}

// ---------- Kalender ----------

export type Level = 0 | 1 | 2 | 3 | 4;

/** Stufe 1 bis 4 im Verhältnis zum stärksten Wert; ohne Wert 0 */
export function level(value: number, max: number): Level {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4))) as Level;
}

export interface MonthCell {
  date: DateStr;
  day: number;
  /** null: noch nicht gezählt oder in der Zukunft */
  stat: DayStat | null;
  future: boolean;
}

/** Ein Monat als Wochenraster ab Montag; Lücken davor sind null */
export function monthGrid(y: number, m: number, days: Record<DateStr, DayStat>, today: DateStr, first: DateStr | null): (MonthCell | null)[] {
  const lead = weekdayIndex(ymd(y, m, 1));
  const cells: (MonthCell | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const date = ymd(y, m, d);
    const future = date > today;
    const counted = first != null && date >= first && !future;
    cells.push({ date, day: d, future, stat: counted ? days[date] ?? { ...ZERO } : null });
  }
  return cells;
}

export interface MonthSummary {
  /** Summe über die gezählten Tage */
  sum: number;
  /** Gezählte Tage: ab dem ersten Zählen und bis heute */
  counted: number;
  /** Durchschnitt je gezähltem Tag; null ohne gezählte Tage */
  avg: number | null;
  /** Stärkster Tag; null, solange kein Tag einen Wert hat */
  best: { date: DateStr; value: number } | null;
}

/** Summe, Schnitt und stärkster Tag eines Monats für eine Kennzahl */
export function monthSummary(cells: (MonthCell | null)[], metric: Metric): MonthSummary {
  let sum = 0;
  let counted = 0;
  let best: MonthSummary["best"] = null;
  for (const c of cells) {
    if (!c?.stat) continue;
    counted++;
    const v = c.stat[metric];
    sum += v;
    if (v > 0 && (!best || v > best.value)) best = { date: c.date, value: v };
  }
  return { sum, counted, avg: counted ? sum / counted : null, best };
}

export interface MonthSum {
  y: number;
  m: number;
  name: string;
  short: string;
  /** null: in diesem Monat wurde noch nicht gezählt */
  stat: DayStat | null;
  /** Gezählte Tage im Monat (ab dem ersten Zählen, bis heute) */
  counted: number;
  partial: boolean;
}

/** Die zwölf Monate eines Jahres mit Summen; Monate vor dem ersten Zählen ohne Wert */
export function yearMonths(y: number, days: Record<DateStr, DayStat>, today: DateStr, first: DateStr | null): MonthSum[] {
  return MONTHS.map((name, m) => {
    const start = ymd(y, m, 1);
    const end = ymd(y, m, daysInMonth(y, m));
    const has = first != null && first <= end && start <= today;
    const from = has && first! > start ? first! : start;
    const to = end > today ? today : end;
    const counted = has ? daysBetween(from, to) + 1 : 0;
    const partial = has && (end > today || first! > start);
    return { y, m, name, short: MON3[m], stat: has ? sumDays(days, start, end) : null, counted, partial };
  });
}

/** Schnitt je gezähltem Tag; macht angebrochene Monate mit vollen vergleichbar */
export const perDay = (sum: number, counted: number): number | null => (counted > 0 ? sum / counted : null);

export const monthTitle = (y: number, m: number): string => `${MONTHS[m]} ${y}`;
export const yearOf = (d: DateStr): number => parseDate(d).getFullYear();
