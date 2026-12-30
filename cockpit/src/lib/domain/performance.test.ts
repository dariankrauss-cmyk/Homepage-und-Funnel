import { describe, expect, it } from "vitest";
import { addDays, isoWeek, monday, parseDate, range, weekKey } from "./dates";
import { pct } from "./format";
import {
  best, dayDone, dayPerf, heatLevel, perfOver, shownDayPerf, streak, sumActivity, sumOutcome, tracksResponses,
  type Days, type Ledger,
} from "./performance";
import { prevDates, spanDates } from "./periods";
import { initialVersions, type Task } from "./tasks";

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, name: id, kind: "check", target: 1, category: "business", area: "input", weight: 1, archived: false, ...over,
});
const versions = initialVersions([
  task("online", { kind: "count", target: 10, weight: 2 }),
  task("calls", { kind: "count", target: 3, weight: 2 }),
  task("sport", { area: "personal", category: "gesundheit" }),
]);
const L = (days: Days): Ledger => ({ versions, days });

describe("Datum", () => {
  it("ISO-Kalenderwochen am Jahreswechsel", () => {
    expect(isoWeek(parseDate("2026-01-01"))).toEqual({ y: 2026, w: 1 });
    expect(isoWeek(parseDate("2027-01-01"))).toEqual({ y: 2026, w: 53 });
    expect(isoWeek(parseDate("2024-12-30"))).toEqual({ y: 2025, w: 1 });
    expect(weekKey("2026-12-06")).toBe("2026-W49");
  });
  it("Tage zählen über die Zeitumstellung hinweg richtig", () => {
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
    expect(range("2026-03-27", "2026-03-31")).toHaveLength(5);
  });
  it("Montag der Woche, auch vom Sonntag aus", () => {
    expect(monday("2026-12-06")).toBe("2026-11-30");
    expect(monday("2026-11-30")).toBe("2026-11-30");
  });
  it("Zeiträume und Vergleichszeitraum gleicher Länge", () => {
    const wk = spanDates("week", "2026-12-06");
    expect(wk[0]).toBe("2026-11-30");
    expect(wk).toHaveLength(7);
    expect(prevDates(wk)).toEqual(range("2026-11-23", "2026-11-29"));
    expect(spanDates("quarter", "2026-12-06")[0]).toBe("2026-10-01");
    expect(spanDates("month", "2026-02-10")).toHaveLength(28);
  });
});

describe("Tagesperformance", () => {
  it("gewichteter Erfüllungsgrad, Übererfüllung zählt höchstens 100 %", () => {
    // online 5/10 (Gewicht 2), calls 9/3 → 1 (Gewicht 2), sport 0 (Gewicht 1)
    const p = dayPerf(L({ "2026-12-01": { counts: { online: 5, calls: 9 } } }), "2026-12-01");
    expect(p).toBeCloseTo((2 * 0.5 + 2 * 1 + 0) / 5);
  });
  it("erreichte Ziele zählen", () => {
    expect(dayDone(L({ "2026-12-01": { counts: { online: 10, sport: 1 } } }), "2026-12-01")).toBe(2);
  });
  it("Ruhetage und künftige Tage zeigen keine Prozentzahl", () => {
    const l = L({ "2026-12-01": { counts: {}, rest: true } });
    expect(shownDayPerf(l, "2026-12-01", "2026-12-06")).toBeNull();
    expect(shownDayPerf(l, "2026-12-07", "2026-12-06")).toBeNull();
  });
});

describe("Fehler 6: kein Nenner heißt „–“, nie eine Null", () => {
  it("nur künftige Tage: kein Ergebnis", () => {
    expect(perfOver(L({}), range("2026-12-07", "2026-12-13"), "2026-12-06")).toBeNull();
    expect(pct(perfOver(L({}), range("2026-12-07", "2026-12-13"), "2026-12-06")?.pct)).toBe("–");
  });
  it("nur Ruhetage: kein Ergebnis", () => {
    const days: Days = { "2026-12-05": { counts: {}, rest: true }, "2026-12-06": { counts: {}, rest: true } };
    expect(perfOver(L(days), ["2026-12-05", "2026-12-06"], "2026-12-06")).toBeNull();
  });
  it("Ruhetage zählen nicht in den Nenner", () => {
    const days: Days = {
      "2026-12-04": { counts: { online: 10, calls: 3, sport: 1 } },
      "2026-12-05": { counts: {}, rest: true },
    };
    expect(perfOver(L(days), ["2026-12-04", "2026-12-05"], "2026-12-06")).toEqual({ pct: 1, days: 1 });
  });
  it("ein vergangener Arbeitstag ohne Einträge zählt als 0 %", () => {
    const full = { counts: { online: 10, calls: 3, sport: 1 } };
    const days: Days = { "2026-12-02": full, "2026-12-04": full };
    const r = perfOver(L(days), ["2026-12-02", "2026-12-03", "2026-12-04"], "2026-12-06");
    expect(r?.days).toBe(3);
    expect(r?.pct).toBeCloseTo(2 / 3, 10);
  });
});

describe("Tage vor dem ersten Eintrag", () => {
  const full = { counts: { online: 10, calls: 3, sport: 1 } };
  it("haben keine Daten und zählen nicht als 0 %", () => {
    const days: Days = { "2026-12-03": full };
    expect(shownDayPerf(L(days), "2026-12-01", "2026-12-06")).toBeNull();
    expect(perfOver(L(days), range("2026-11-30", "2026-12-06"), "2026-12-06")?.days).toBe(4);
  });
  it("ohne jeden Eintrag zählt nur heute", () => {
    const r = perfOver(L({}), range("2026-11-30", "2026-12-06"), "2026-12-06");
    expect(r).toEqual({ pct: 0, days: 1 });
    expect(shownDayPerf(L({}), "2026-12-05", "2026-12-06")).toBeNull();
  });
  it("ein Eintrag in der Zukunft versteckt den heutigen Tag nicht", () => {
    const days: Days = { "2026-12-10": full };
    expect(shownDayPerf(L(days), "2026-12-06", "2026-12-06")).toBe(0);
  });
  it("die Erfolgsserie endet am ersten Eintrag", () => {
    const days: Days = { "2026-12-04": full, "2026-12-05": full, "2026-12-06": full };
    expect(streak(L(days), "2026-12-06")).toBe(3);
  });
});

describe("Erfolgsserie und Bestleistung", () => {
  const full = { counts: { online: 10, calls: 3, sport: 1 } };
  it("Ruhetage überspringen, brechen aber nicht", () => {
    const days: Days = { "2026-12-03": full, "2026-12-04": { counts: {}, rest: true }, "2026-12-05": full };
    expect(streak(L(days), "2026-12-05")).toBe(2);
  });
  it("heute noch nicht erreicht: die Serie zählt bis gestern", () => {
    const days: Days = { "2026-12-04": full, "2026-12-05": full, "2026-12-06": { counts: { online: 1 } } };
    expect(streak(L(days), "2026-12-06")).toBe(2);
  });
  it("Bestleistung ignoriert Zukunft und Ruhetage", () => {
    const days: Days = {
      "2026-12-01": { counts: { online: 5 } },
      "2026-12-02": { counts: { online: 10, calls: 3, sport: 1 }, rest: true },
      "2026-12-09": full,
    };
    expect(best(L(days), "2026-12-06")).toEqual({ date: "2026-12-01", pct: 0.2 });
  });
});

describe("Summen und Heatmap", () => {
  it("Aktivität je Kanal und Ergebnisse", () => {
    const days: Days = {
      "2026-12-01": { counts: { online: 4, calls: 2 }, appointments: { online: 1, calls: 1 }, clients: 1, revenue: 1200 },
      "2026-12-02": { counts: { offline: 3, ttv: 1 }, appointments: { offline: 2 }, partners: 1 },
    };
    const dates = ["2026-12-01", "2026-12-02"];
    expect(sumActivity(days, dates)).toEqual({ online: 4, offline: 3, ttv: 1, calls: 2, total: 10 });
    expect(sumOutcome(days, dates)).toMatchObject({ appointments: 4, clients: 1, partners: 1, revenue: 1200 });
  });
  it("Rückmeldungen und eigene Felder: summiert je Kennung, Unsinn zählt als 0", () => {
    const days = {
      "2026-12-01": { counts: {}, responses: 3, extra: { xa: 2, xb: 1 } },
      "2026-12-02": { counts: {}, responses: -4, extra: { xa: 1, xb: Number.NaN, xc: -1 } },
    } as Days;
    const o = sumOutcome(days, ["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(o.responses).toBe(3);
    expect(o.extra).toEqual({ xa: 3, xb: 1 });
    expect(tracksResponses(days)).toBe(true);
    expect(tracksResponses({ "2026-12-01": { counts: { online: 3 } } })).toBe(false);
  });
  it("Heatmap-Stufen", () => {
    expect([null, 0, 0.1, 0.25, 0.5, 0.8, 0.99, 1, 1.2].map(heatLevel)).toEqual([0, 0, 1, 2, 3, 4, 4, 5, 5]);
  });
});
