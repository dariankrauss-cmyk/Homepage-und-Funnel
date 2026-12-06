/**
 * Datumsrechnung. Übernommen aus dem Prototyp.
 *
 * Ein Tag ist überall ein String "YYYY-MM-DD" in Ortszeit. Strings lassen sich
 * direkt vergleichen ("2026-01-02" < "2026-01-10") und sind frei von
 * Zeitzonen-Verschiebungen, solange nur über diese Funktionen gerechnet wird.
 */

export type DateStr = string;

export const MONTHS = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
] as const;
export const MON3 = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"] as const;
export const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;

export const pad = (n: number): string => String(n).padStart(2, "0");

/** Monat m ist nullbasiert (0 = Januar), wie bei Date. */
export const ymd = (y: number, m: number, d: number): DateStr => `${y}-${pad(m + 1)}-${pad(d)}`;

export const daysInMonth = (y: number, m: number): number => new Date(y, m + 1, 0).getDate();

export function parseDate(s: DateStr): Date {
  const p = String(s).split("-");
  return new Date(+p[0], +p[1] - 1, +p[2]);
}

export function toDateStr(dt: Date): DateStr {
  return ymd(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export function todayStr(now: Date = new Date()): DateStr {
  return toDateStr(now);
}

export function addDays(s: DateStr, n: number): DateStr {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

/** Ganze Tage von a bis b (b - a). */
export function daysBetween(a: DateStr, b: DateStr): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5);
}

/** ISO-8601-Kalenderwoche: Woche mit dem ersten Donnerstag ist KW 1. */
export function isoWeek(dt: Date): { y: number; w: number } {
  const d = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
  const dn = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dn);
  const ys = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { y: d.getUTCFullYear(), w: Math.ceil(((d.getTime() - ys.getTime()) / 864e5 + 1) / 7) };
}

export const weekKey = (s: DateStr): string => {
  const o = isoWeek(parseDate(s));
  return `${o.y}-W${pad(o.w)}`;
};

export const monthKey = (y: number, m: number): string => `${y}-${pad(m + 1)}`;

export function monday(s: DateStr): DateStr {
  const d = parseDate(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toDateStr(d);
}

/** Alle Tage von a bis b einschließlich. Begrenzt auf gut vier Jahre. */
export function range(a: DateStr, b: DateStr): DateStr[] {
  const out: DateStr[] = [];
  let c = a;
  let guard = 0;
  while (c <= b && guard++ < 1500) {
    out.push(c);
    c = addDays(c, 1);
  }
  return out;
}

export const weekdayIndex = (s: DateStr): number => (parseDate(s).getDay() + 6) % 7;
export const weekdayShort = (s: DateStr): string => WEEKDAYS[weekdayIndex(s)];

export const fmtLong = (s: DateStr): string => {
  const d = parseDate(s);
  return `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

export const fmtShort = (s: DateStr): string => {
  const d = parseDate(s);
  return `${d.getDate()}. ${MON3[d.getMonth()]}`;
};

export const isDateStr = (s: unknown): s is DateStr =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDateStr(parseDate(s)) === s;
