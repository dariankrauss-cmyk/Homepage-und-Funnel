import { describe, expect, it } from "vitest";
import { metricOn, outputPace, profile, revenueTrend, seriesOption, seriesOptions, seriesTotals, seriesWithPrev, targetRows } from "./analysis";
import { range } from "./dates";
import type { Days, Ledger } from "./performance";
import { initialVersions, type Task, type TaskVersion } from "./tasks";

const TODAY = "2026-12-06";
const task = (id: string, target: number, extra: Partial<Task> = {}): Task => ({
  id, name: id, kind: "count", target, category: "business", area: "input", weight: 1, archived: false, ...extra,
});
const ledger = (days: Days, tasks: Task[] = [task("online", 10), task("calls", 5)]): Ledger => ({ versions: initialVersions(tasks), days });

describe("Verlauf je Tag", () => {
  const L = ledger({
    "2026-12-02": { counts: { online: 4, calls: 2 }, appointments: { online: 1, calls: 1 }, revenue: 900 },
    "2026-12-03": { counts: {}, rest: true },
    "2026-12-05": { counts: { online: 10, calls: 5 }, clients: 1 },
    "2026-12-09": { counts: { online: 50 } },
  });

  it("zeigt null vor dem ersten Eintrag und in der Zukunft, sonst den Wert", () => {
    expect(metricOn(L, "2026-12-01", "activity", TODAY)).toBeNull();
    expect(metricOn(L, "2026-12-02", "activity", TODAY)).toBe(6);
    expect(metricOn(L, "2026-12-04", "activity", TODAY)).toBe(0);
    expect(metricOn(L, "2026-12-09", "activity", TODAY)).toBeNull();
    expect(metricOn(L, "2026-12-02", "appointments", TODAY)).toBe(2);
    expect(metricOn(L, "2026-12-02", "revenue", TODAY)).toBe(900);
    expect(metricOn(L, "2026-12-05", "clients", TODAY)).toBe(1);
    expect(metricOn(L, "2026-12-05", "partners", TODAY)).toBe(0);
  });

  it("bietet Rückmeldungen erst an, wenn welche gezählt sind, und Abschlussfelder mit deinen Namen", () => {
    expect(seriesOptions(L).map((o) => o.id)).toEqual(["activity", "appointments", "clients", "partners", "revenue", "performance"]);
    const own: Ledger = {
      ...L,
      days: { ...L.days, "2026-12-04": { counts: { online: 2 }, responses: 2, extra: { xpolicen0001: 3 } } },
      closing: { names: { clients: "Kunden" }, extra: [{ id: "xpolicen0001", name: "Policen" }], removed: [] },
    };
    const opts = seriesOptions(own);
    expect(opts.map((o) => o.label)).toEqual(["Kontaktversuche", "Rückmeldungen", "Termine", "Kunden", "Vertriebspartner", "Policen", "Umsatz", "Tagesleistung"]);
    expect(opts.filter((o) => o.closing).map((o) => o.id)).toEqual(["clients", "partners", "extra:xpolicen0001"]);
    expect(metricOn(own, "2026-12-04", "responses", TODAY)).toBe(2);
    expect(metricOn(own, "2026-12-04", "extra:xpolicen0001", TODAY)).toBe(3);
    expect(metricOn(own, "2026-12-05", "extra:xpolicen0001", TODAY)).toBe(0);
    // Ein entferntes Feld steht nicht mehr zur Wahl; gewählt war es, gilt wieder „Termine“.
    expect(seriesOption({ ...own, closing: { names: {}, extra: [], removed: [] } }, "extra:xpolicen0001").id).toBe("appointments");
  });

  it("lässt bei der Tagesleistung Ruhetage leer", () => {
    expect(metricOn(L, "2026-12-03", "performance", TODAY)).toBeNull();
    // (4/10 + 2/5) / 2 = 0,4
    expect(metricOn(L, "2026-12-02", "performance", TODAY)).toBeCloseTo(0.4);
    expect(metricOn(L, "2026-12-05", "performance", TODAY)).toBe(1);
  });

  it("stellt den Vorzeitraum Tag für Tag daneben", () => {
    const week = range("2026-11-30", "2026-12-06");
    const prev = range("2026-11-23", "2026-11-29");
    const s = seriesWithPrev(L, week, prev, "activity", TODAY, null);
    expect(s).toHaveLength(7);
    expect(s[2]).toEqual({ date: "2026-12-02", v: 6, prevDate: "2026-11-25", prev: null });
    expect(s[0].v).toBeNull();
  });

  it("richtet vor der Verlaufsgrenze aus, damit nichts verrutscht", () => {
    const q = range("2026-10-01", "2026-12-31");
    const prevQ = range("2026-07-01", "2026-09-30");
    const s = seriesWithPrev(L, q, prevQ, "activity", TODAY, "2026-11-07");
    expect(s[0].date).toBe("2026-11-07");
    // 7. November ist der 38. Tag des Quartals, also gegen den 7. August, der vor der Grenze liegt
    expect(s[0].prevDate).toBeNull();
    const m = seriesWithPrev(L, range("2026-12-01", "2026-12-31"), range("2026-11-01", "2026-11-30"), "activity", TODAY, "2026-11-07");
    expect(m[0]).toMatchObject({ date: "2026-12-01", prevDate: null });
    expect(m[6]).toMatchObject({ date: "2026-12-07", prevDate: "2026-11-07" });
    // Der November hat keinen 31.
    expect(m[30]).toMatchObject({ date: "2026-12-31", prevDate: null, prev: null });
  });

  it("summiert auf gleichem Stand und mittelt die Tagesleistung", () => {
    const cur = range("2026-11-30", "2026-12-06");
    expect(seriesTotals(L, cur, range("2026-11-23", "2026-11-29"), "activity", TODAY)).toEqual({ cur: 21, prev: null, kind: "sum" });
    const perf = seriesTotals(L, cur, [], "performance", TODAY);
    expect(perf.kind).toBe("avg");
    // Arbeitstage 2.12. (40 %), 4.12. (0 %), 5.12. (100 %), 6.12. (0 %); der 3.12. ist Ruhetag
    expect(perf.cur).toBeCloseTo(1.4 / 4);
    expect(perf.prev).toBeNull();
  });
});

describe("Soll und Ist", () => {
  it("zählt das Soll erst ab dem ersten Eintrag und ohne Ruhetage, mit der damals gültigen Fassung", () => {
    const versions: TaskVersion[] = [
      ...initialVersions([task("online", 10), task("calls", 5), task("alt", 1, { archived: true })]),
      { ...task("calls", 8), validFrom: "2026-12-04", position: 1 },
    ];
    const L: Ledger = {
      versions,
      days: {
        "2026-12-02": { counts: { online: 12, calls: 5 } },
        "2026-12-03": { counts: { online: 2 }, rest: true },
        "2026-12-04": { counts: { online: 3, calls: 8 } },
      },
    };
    const rows = targetRows(L, range("2026-11-30", "2026-12-06"), TODAY);
    // Soll: 2.12., 4.12., 5.12., 6.12. (vier Arbeitstage ab dem ersten Eintrag)
    expect(rows).toEqual([
      { id: "online", name: "online", actual: 17, target: 40 },
      // calls: 5 am 2.12., ab 4.12. gilt 8: 5 + 8 + 8 + 8
      { id: "calls", name: "calls", actual: 13, target: 29 },
    ]);
  });

  it("hat ohne Einträge nur das Soll von heute", () => {
    const rows = targetRows(ledger({}), range("2026-11-30", "2026-12-06"), TODAY);
    expect(rows.map((r) => r.target)).toEqual([10, 5]);
  });
});

describe("Leistungsprofil", () => {
  const goals = { "2026-12": { appointments: 31, clients: 0, partners: 0, revenue: 3100 }, "2026-11": { appointments: 30, clients: 0, partners: 0, revenue: 0 } };

  it("misst den Output gegen das anteilige Monatsziel, je Monat mit dessen Ziel", () => {
    const days: Days = { "2026-12-01": { counts: {}, appointments: { online: 1 }, revenue: 100 } };
    // Ein Dezembertag: Soll 1 Termin und 100 € Umsatz, beides erreicht
    expect(outputPace(days, ["2026-12-01"], goals)).toBe(1);
    // Zwei Tage über den Monatswechsel: Soll 1 + 1 Termin, 100 € Umsatz; Ist 1 Termin, 100 €
    expect(outputPace(days, ["2026-11-30", "2026-12-01"], goals)).toBeCloseTo((0.5 + 1) / 2);
    // Mehr als das Soll zählt höchstens 100 %
    const many: Days = { "2026-12-01": { counts: {}, appointments: { online: 9 }, revenue: 900 } };
    expect(outputPace(many, ["2026-12-01"], goals)).toBe(1);
    expect(outputPace(days, ["2026-12-01"], {})).toBeNull();
  });

  it("zeigt je Kategorie den Erfüllungsgrad und sagt, wo es keine Aufgaben gibt", () => {
    const L = ledger(
      { "2026-12-05": { counts: { online: 5, sport: 1 } } },
      [task("online", 10), task("sport", 1, { kind: "check", category: "gesundheit", area: "personal" })],
    );
    const p = profile(L, ["2026-12-05"], ["2026-11-28"], TODAY, goals);
    expect(p.map((a) => a.label)).toEqual(["Business", "Gesundheit", "Entwicklung", "Routinen", "Output"]);
    expect(p[0]).toMatchObject({ id: "business", cur: 0.5, prev: null, basis: "Durchschnitt über 1 Arbeitstag" });
    expect(p[1].cur).toBe(1);
    expect(p[2]).toMatchObject({ cur: null, basis: "keine Aufgaben dieser Kategorie im Zeitraum" });
    // Der Vorzeitraum liegt vor dem ersten Eintrag: kein Wert statt 0 %
    expect(p[4]).toMatchObject({ id: "output", cur: 0, prev: null, basis: "gegen das anteilige Monatsziel" });
  });

  it("rechnet den Output erst ab dem ersten Eintrag gegen das Monatsziel", () => {
    // Erster Eintrag am 3.12.; Ziel 31 Termine, also 1 je Tag. 3. bis 6.12.: Soll 4, Ist 4.
    const L = ledger({
      "2026-12-03": { counts: {}, appointments: { online: 2 } },
      "2026-12-05": { counts: {}, appointments: { calls: 2 } },
    });
    const g = { "2026-12": { appointments: 31, clients: 0, partners: 0, revenue: 0 } };
    const out = profile(L, range("2026-12-01", "2026-12-06"), range("2026-11-24", "2026-11-29"), TODAY, g).at(-1)!;
    expect(out.cur).toBe(1);
    expect(out.prev).toBeNull();
  });
});

describe("Umsatzentwicklung", () => {
  const days: Days = {
    "2025-03-10": { counts: {}, revenue: 1000, clients: 1 },
    "2025-12-02": { counts: {}, revenue: 400 },
    "2026-01-15": { counts: {}, revenue: 2000, clients: 1 },
    "2026-06-10": { counts: {}, revenue: 6000, clients: 2 },
    "2026-12-02": { counts: {}, revenue: 1500, clients: 1 },
    "2026-12-20": { counts: {}, revenue: 9999 },
  };
  const L = ledger(days);
  const goals = { "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 5000 }, "2026-06": { appointments: 0, clients: 0, partners: 0, revenue: 4000 } };

  it("zeigt zwölf Monate bis heute, mit Zielen, laufendem Monat und Monatsdurchschnitt", () => {
    const r = revenueTrend(L, goals, TODAY, null);
    expect(r.months).toHaveLength(12);
    expect(r.months[0]).toMatchObject({ key: "2026-01", short: "Jan", label: "Januar 2026", revenue: 2000, partial: false, since: null, goal: null });
    expect(r.months[5]).toMatchObject({ key: "2026-06", revenue: 6000, goal: 4000 });
    // Dezember zählt bis heute: der 20. liegt in der Zukunft
    expect(r.months[11]).toMatchObject({ key: "2026-12", revenue: 1500, goal: 5000, partial: true });
    expect(r.avgMonth).toEqual({ v: 8000 / 11, months: 11 });
    expect(r.perClient).toEqual({ v: 9500 / 4, revenue: 9500, clients: 4 });
    expect(r.best?.key).toBe("2026-06");
    expect(r.yearGoal).toEqual({ goal: 9000, months: 2 });
  });

  it("vergleicht seit Jahresbeginn mit dem Vorjahr bis zum gleichen Tag", () => {
    const r = revenueTrend(L, goals, TODAY, null);
    expect(r.ytd).toMatchObject({ revenue: 9500, from: "2026-01-01", to: TODAY, prev: 1400, prevFrom: "2025-01-01", prevTo: "2025-12-06", prevMissing: null });
    // Der erste Eintrag lag im März des Vorjahres: Vorjahreswert ist unvollständig
    expect(r.ytd.prevSince).toBe("2025-03-10");
  });

  it("sagt, warum ein Vorjahreswert fehlt", () => {
    expect(revenueTrend(L, goals, TODAY, "2025-12-07").ytd).toMatchObject({ prev: null, prevMissing: "Das Vorjahr liegt vor dem Verlauf deines Tarifs." });
    const fresh = ledger({ "2026-11-02": { counts: {}, revenue: 300 } });
    expect(revenueTrend(fresh, {}, TODAY, null).ytd).toMatchObject({ prev: null, prevMissing: "Im Vorjahr gibt es noch keine Einträge." });
  });

  it("lässt Monate vor dem ersten Eintrag leer und markiert den angeschnittenen", () => {
    const fresh = ledger({ "2026-11-15": { counts: {}, revenue: 300, clients: 1 } });
    const r = revenueTrend(fresh, {}, TODAY, null);
    expect(r.months[9].revenue).toBeNull();
    expect(r.months[10]).toMatchObject({ key: "2026-11", revenue: 300, since: "2026-11-15" });
    // Weder der angeschnittene November noch der laufende Dezember zählen als voller Monat
    expect(r.avgMonth).toEqual({ v: null, months: 0 });
    expect(r.best?.key).toBe("2026-11");
    expect(r.yearGoal).toBeNull();
  });

  it("schneidet an der Verlaufsgrenze und kennzeichnet Monate aus dem Vorjahr", () => {
    const r = revenueTrend(L, goals, "2027-02-10", "2026-02-11");
    expect(r.months.map((m) => m.short).slice(0, 2)).toEqual(["Mär 26", "Apr 26"]);
    expect(r.months.at(-1)).toMatchObject({ short: "Feb", partial: true, revenue: 0 });
    // Seit Jahresbeginn 2027, das Vorjahr liegt vor der Grenze
    expect(r.ytd).toMatchObject({ revenue: 0, from: "2027-01-01", prevMissing: "Das Vorjahr liegt vor dem Verlauf deines Tarifs." });
  });

  it("bleibt ohne Einträge leer, ohne durch null zu teilen", () => {
    const r = revenueTrend(ledger({}), {}, TODAY, null);
    expect(r.months.every((m) => m.revenue === null)).toBe(true);
    expect(r.perClient.v).toBeNull();
    expect(r.avgMonth.v).toBeNull();
    expect(r.best).toBeNull();
    expect(r.ytd.revenue).toBe(0);
  });
});
