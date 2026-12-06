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
