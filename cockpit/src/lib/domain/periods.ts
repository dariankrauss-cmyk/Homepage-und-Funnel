/** Zeiträume für Auswertungen. Übernommen aus dem Prototyp. */
import {
  addDays, daysInMonth, fmtLong, fmtShort, isoWeek, monday, MONTHS, pad, parseDate, range, ymd,
  type DateStr,
} from "./dates";

export type Span = "today" | "week" | "month" | "quarter" | "year" | "custom";

export const SPANS: { id: Span; name: string }[] = [
  { id: "today", name: "Heute" },
  { id: "week", name: "Woche" },
  { id: "month", name: "Monat" },
  { id: "quarter", name: "Quartal" },
  { id: "year", name: "Jahr" },
  { id: "custom", name: "Zeitraum" },
];

export interface CustomRange {
  from: DateStr;
  to: DateStr;
}

const ordered = (c: CustomRange): CustomRange => (c.from <= c.to ? c : { from: c.to, to: c.from });

export function monthDates(y: number, m: number): DateStr[] {
  return range(ymd(y, m, 1), ymd(y, m, daysInMonth(y, m)));
}

export function spanDates(span: Span, today: DateStr, custom?: CustomRange): DateStr[] {
  const now = parseDate(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (span) {
    case "today":
      return [today];
    case "week": {
      const mo = monday(today);
      return range(mo, addDays(mo, 6));
    }
    case "month":
      return monthDates(y, m);
    case "quarter": {
      const q = Math.floor(m / 3) * 3;
      return range(ymd(y, q, 1), ymd(y, q + 2, daysInMonth(y, q + 2)));
    }
    case "year":
      return range(ymd(y, 0, 1), ymd(y, 11, 31));
    case "custom": {
      const c = ordered(custom ?? { from: today, to: today });
      return range(c.from, c.to);
    }
  }
}

export function spanLabel(span: Span, today: DateStr, custom?: CustomRange): string {
  const now = parseDate(today);
  switch (span) {
    case "today":
      return fmtLong(today);
    case "week": {
      const mo = monday(today);
      return `KW ${pad(isoWeek(parseDate(mo)).w)} · ${fmtShort(mo)} – ${fmtShort(addDays(mo, 6))}`;
    }
    case "month":
      return `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    case "quarter":
      return `${Math.floor(now.getMonth() / 3) + 1}. Quartal ${now.getFullYear()}`;
    case "year":
      return String(now.getFullYear());
    case "custom": {
      const c = ordered(custom ?? { from: today, to: today });
      return `${fmtShort(c.from)} – ${fmtShort(c.to)}`;
    }
  }
}

/** Vergleichszeitraum gleicher Länge direkt davor. */
export function prevDates(dates: readonly DateStr[]): DateStr[] {
  if (!dates.length) return [];
  const end = addDays(dates[0], -1);
  const start = addDays(end, -(dates.length - 1));
  return range(start, end);
}

function shiftMonths(d: DateStr, n: number): DateStr {
  const p = parseDate(d);
  const total = p.getFullYear() * 12 + p.getMonth() + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  return ymd(y, m, Math.min(p.getDate(), daysInMonth(y, m)));
}

/** Vorperiode im Kalender: gestern, Vorwoche, Vormonat, Vorquartal, Vorjahr; beim freien Zeitraum gleich viele Tage direkt davor. */
export function prevSpanDates(span: Span, today: DateStr, custom?: CustomRange): DateStr[] {
  if (span === "custom") return prevDates(spanDates("custom", today, custom));
  if (span === "today") return [addDays(today, -1)];
  if (span === "week") return spanDates("week", addDays(today, -7));
  return spanDates(span, shiftMonths(today, span === "month" ? -1 : span === "quarter" ? -3 : -12));
}

/** Wie ein Vergleich in der Oberfläche heißt: kurz neben der Zahl, lang als Erklärung, dazu der Name des Vorzeitraums. */
export const COMPARE: Record<Span, { short: string; long: string; prev: string }> = {
  today: { short: "gegen gestern", long: "Vergleich mit gestern", prev: "Gestern" },
  week: { short: "gegen Vorwoche", long: "Vergleich mit der Vorwoche bis zum gleichen Wochentag", prev: "Vorwoche" },
  month: { short: "gegen Vormonat", long: "Vergleich mit dem Vormonat bis zum gleichen Tag", prev: "Vormonat" },
  quarter: { short: "gegen Vorquartal", long: "Vergleich mit dem Vorquartal bis zum gleichen Tag", prev: "Vorquartal" },
  year: { short: "gegen Vorjahr", long: "Vergleich mit dem Vorjahr bis zum gleichen Tag", prev: "Vorjahr" },
  custom: { short: "gegen Zeitraum davor", long: "Vergleich mit gleich vielen Tagen direkt davor", prev: "Zeitraum davor" },
};

/**
 * Fairer Vergleich von Summen. Im laufenden Zeitraum zählen nur die Tage bis
 * heute, in der Vorperiode nur die Tage bis zum gleichen Stand. Am Mittwoch
 * steht also Montag bis Mittwoch gegen Montag bis Mittwoch der Vorwoche, nicht
 * gegen die ganze Vorwoche.
 */
export function comparableDates(span: Span, today: DateStr, custom?: CustomRange): { cur: DateStr[]; prev: DateStr[] } {
  const cur = spanDates(span, today, custom).filter((d) => d <= today);
  const prevAll = prevSpanDates(span, today, custom);
  if (span === "custom") return { cur, prev: prevAll.slice(0, cur.length) };
  if (span === "today") return { cur, prev: prevAll };
  const end = span === "week" ? addDays(today, -7) : shiftMonths(today, span === "month" ? -1 : span === "quarter" ? -3 : -12);
  return { cur, prev: prevAll.filter((d) => d <= end) };
}

/** Montag der ISO-Woche w im ISO-Jahr y. Der 4. Januar liegt immer in KW 1. */
export function isoWeekMonday(y: number, w: number): DateStr {
  return addDays(monday(ymd(y, 0, 4)), (w - 1) * 7);
}

/**
 * Bezeichnung und letzter Tag eines Rückblicks. Schlüssel wie im Prototyp:
 * "2026-W48" für eine Woche, "M2026-11" für einen Monat.
 */
export function reflectionInfo(key: string): { label: string; end: DateStr } | null {
  const w = /^(\d{4})-W(\d{2})$/.exec(key);
  if (w) return { label: `KW ${w[2]} · ${w[1]}`, end: addDays(isoWeekMonday(+w[1], +w[2]), 6) };
  const m = /^M(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  if (m) {
    const y = +m[1];
    const mo = +m[2] - 1;
    return { label: `${MONTHS[mo]} ${y}`, end: ymd(y, mo, daysInMonth(y, mo)) };
  }
  return null;
}
