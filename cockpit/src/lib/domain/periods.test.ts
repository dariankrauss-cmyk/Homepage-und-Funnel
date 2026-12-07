import { describe, expect, it } from "vitest";
import { weekKey } from "./dates";
import { comparableDates, isoWeekMonday, prevSpanDates, reflectionInfo, spanDates } from "./periods";

const ends = (a: string[]) => [a[0], a[a.length - 1], a.length];

describe("Vergleichszeiträume", () => {
  it("Vorperiode folgt dem Kalender", () => {
    expect(prevSpanDates("today", "2026-12-06")).toEqual(["2026-12-05"]);
    expect(ends(prevSpanDates("week", "2026-12-06"))).toEqual(["2026-11-23", "2026-11-29", 7]);
    expect(ends(prevSpanDates("month", "2026-12-06"))).toEqual(["2026-11-01", "2026-11-30", 30]);
    expect(ends(prevSpanDates("month", "2027-01-15"))).toEqual(["2026-12-01", "2026-12-31", 31]);
    expect(ends(prevSpanDates("quarter", "2026-12-06"))).toEqual(["2026-07-01", "2026-09-30", 92]);
    expect(ends(prevSpanDates("quarter", "2027-02-10"))).toEqual(["2026-10-01", "2026-12-31", 92]);
    expect(ends(prevSpanDates("year", "2026-12-06"))).toEqual(["2025-01-01", "2025-12-31", 365]);
  });

  it("vergleicht Summen auf gleichem Stand: Mittwoch gegen Mittwoch", () => {
    const { cur, prev } = comparableDates("week", "2026-12-02");
    expect(cur).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(prev).toEqual(["2026-11-23", "2026-11-24", "2026-11-25"]);
  });

  it("Monat bis zum gleichen Tag, auch wenn der Vormonat kürzer ist", () => {
    expect(ends(comparableDates("month", "2026-12-06").prev)).toEqual(["2026-11-01", "2026-11-06", 6]);
    const end = comparableDates("month", "2027-03-31");
    expect(ends(end.cur)).toEqual(["2027-03-01", "2027-03-31", 31]);
    expect(ends(end.prev)).toEqual(["2027-02-01", "2027-02-28", 28]);
  });

  it("Quartal und Jahr bis zum gleichen Kalendertag", () => {
    expect(ends(comparableDates("quarter", "2026-05-31").prev)).toEqual(["2026-01-01", "2026-02-28", 59]);
    expect(ends(comparableDates("year", "2029-03-01").prev)).toEqual(["2028-01-01", "2028-03-01", 61]);
  });

  it("freier Zeitraum: nur vergangene Tage und gleich viele Tage im Zeitraum davor", () => {
    const r = comparableDates("custom", "2026-12-06", { from: "2026-12-01", to: "2026-12-10" });
    expect(ends(r.cur)).toEqual(["2026-12-01", "2026-12-06", 6]);
    expect(ends(r.prev)).toEqual(["2026-11-21", "2026-11-26", 6]);
    const future = comparableDates("custom", "2026-12-06", { from: "2026-12-20", to: "2026-12-24" });
    expect(future).toEqual({ cur: [], prev: [] });
  });

  it("der Zeitraum selbst bleibt vollständig", () => {
    expect(spanDates("week", "2026-12-02").length).toBe(7);
  });
});

describe("Rückblicke", () => {
  it("findet den Montag einer ISO-Woche, auch über den Jahreswechsel", () => {
    expect(isoWeekMonday(2026, 49)).toBe("2026-11-30");
    expect(isoWeekMonday(2026, 1)).toBe("2025-12-29");
    expect(isoWeekMonday(2027, 1)).toBe("2027-01-04");
    expect(weekKey(isoWeekMonday(2026, 53))).toBe("2026-W53");
  });
  it("benennt Wochen- und Monatsrückblicke und kennt ihr Ende", () => {
    expect(reflectionInfo("2026-W49")).toEqual({ label: "KW 49 · 2026", end: "2026-12-06" });
    expect(reflectionInfo("M2026-02")).toEqual({ label: "Februar 2026", end: "2026-02-28" });
    expect(reflectionInfo("M2026-13")).toBeNull();
    expect(reflectionInfo("Notiz")).toBeNull();
  });
});
