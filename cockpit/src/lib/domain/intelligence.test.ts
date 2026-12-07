import { describe, expect, it } from "vitest";
import { addDays, range } from "./dates";
import {
  channelSuccess, compare, consistencyIndex, countedDays, disciplineIndex, forecastMonth, longestStreak,
  negativeTrends, personalScore, records, scores, simulate, suggestAssumptions, type SimInput,
} from "./intelligence";
import type { Days, Ledger } from "./performance";
import { initialVersions, type Task } from "./tasks";

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, name: id, kind: "check", target: 1, category: "business", area: "input", weight: 1, archived: false, ...over,
});
const versions = initialVersions([
  task("online", { kind: "count", target: 10, weight: 2 }),
  task("calls", { kind: "count", target: 4, weight: 2 }),
  task("sport", { area: "personal", category: "gesundheit" }),
]);
const L = (days: Days): Ledger => ({ versions, days });
const TODAY = "2026-12-06";

/** n Tage bis heute mit gleichen Zählern. */
function fill(n: number, counts: Record<string, number>, extra: Partial<Days[string]> = {}): Days {
  const out: Days = {};
  for (const d of range(addDays(TODAY, -(n - 1)), TODAY)) out[d] = { counts: { ...counts }, ...extra };
  return out;
}

describe("Scores", () => {
  it("geben ohne genug Daten null mit Begründung, nie 0", () => {
    const s = scores(L({}), {}, TODAY);
    expect(s.performance.value).toBeNull();
    expect(s.performance.why).toMatch(/Zu wenig Daten/);
    expect(s.discipline.value).toBeNull();
  });

  it("rechnen volle Erfüllung als 100", () => {
    const days = fill(10, { online: 10, calls: 4, sport: 1 });
    const s = scores(L(days), {}, TODAY);
    expect(s.business.value).toBe(100);
    expect(s.personal.value).toBe(100);
    expect(s.discipline.value).toBe(100);
    expect(s.consistency.value).toBe(100);
    expect(s.performance.value).toBe(100);
    expect(s.performance.days).toBe(10);
  });

  it("gewichten nachvollziehbar und nennen die Teile", () => {
    // Business halb erfüllt, Personal voll: jeden Tag gleich.
    const days = fill(10, { online: 5, calls: 2, sport: 1 });
    const s = scores(L(days), {}, TODAY);
    expect(s.business.value).toBe(50);
    expect(s.personal.value).toBe(100);
    // Tagesleistung: (2×0,5 + 2×0,5 + 1×1) / 5 = 60 %, unter 80 % → Disziplin 0
    expect(s.discipline.value).toBe(0);
    expect(s.consistency.value).toBe(100);
    // 0,4×50 + 0,25×100 + 0,2×0 + 0,15×100 = 60
    expect(s.performance.value).toBe(60);
    expect(s.performance.parts?.map((p) => p.label)).toEqual(["Business", "Personal", "Disziplin", "Konsistenz"]);
  });

  it("nimmt Monatsziele zur Hälfte in den Business-Score", () => {
    const days = fill(6, { online: 10, calls: 4, sport: 1 });
    days[TODAY] = { ...days[TODAY], appointments: { online: 5 } };
    const s = scores(L(days), { "2026-12": { appointments: 10, clients: 0, partners: 0, revenue: 0 } }, TODAY);
    // Aktivität 100 %, Ergebnis 5 von 10 = 50 % → 75
    expect(s.business.value).toBe(75);
  });

  it("zählen Ruhetage und Tage vor dem ersten Eintrag nicht", () => {
    const days = fill(5, { online: 10, calls: 4, sport: 1 });
    days[addDays(TODAY, -2)] = { counts: {}, rest: true };
    expect(countedDays(L(days), TODAY)).toHaveLength(4);
    expect(personalScore(L(days), TODAY).days).toBe(4);
  });

  it("misst Schwankung im Konsistenz-Index", () => {
    const days: Days = {};
    range(addDays(TODAY, -9), TODAY).forEach((d, i) => {
      days[d] = { counts: i % 2 ? { online: 10, calls: 4, sport: 1 } : {} };
    });
    // abwechselnd 0 % und 100 %: Standardabweichung 50 Prozentpunkte → 0
    expect(consistencyIndex(L(days), TODAY).value).toBe(0);
    expect(disciplineIndex(L(days), TODAY).value).toBe(50);
  });
});

describe("Rekorde und Vergleiche", () => {
  it("findet beste Tage, Wochen und Serien", () => {
    const days = fill(14, { online: 10, calls: 4, sport: 1 });
    days[addDays(TODAY, -5)] = { counts: { online: 30, calls: 4, sport: 1 }, revenue: 1200 };
    days[addDays(TODAY, -6)] = { counts: { online: 1 } };
    const r = records(L(days), TODAY);
    const by = Object.fromEntries(r.map((x) => [x.id, x]));
    expect(by.day.value).toBe("100 %");
    expect(by.activity.value).toBe("34");
    expect(by.revenue.value).toBe("1.200 €");
    expect(longestStreak(L(days), TODAY).n).toBe(7);
  });

  it("vergleicht Woche gegen Vorwoche auf gleichem Stand", () => {
    const days: Days = {
      "2026-11-30": { counts: { online: 10 } },
      "2026-11-23": { counts: { online: 5 } },
      "2026-11-29": { counts: { online: 99 } }, // Sonntag der Vorwoche: nach dem Stand von heute? Heute ist Sonntag, zählt also mit
    };
    const c = compare(L(days), "week", TODAY);
    const act = c.rows.find((r) => r.label === "Kontaktversuche")!;
    expect(act.cur).toBe(10);
    expect(act.prev).toBe(104);
    expect(act.change).toBeCloseTo(10 / 104 - 1);
  });
});

describe("Trends und Kanäle", () => {
  it("meldet deutliche Rückgänge mit Zahlen, kleine Schwankungen nicht", () => {
    const days: Days = {};
    for (const d of range(addDays(TODAY, -27), addDays(TODAY, -14))) days[d] = { counts: { calls: 4 } };
    for (const d of range(addDays(TODAY, -13), TODAY)) days[d] = { counts: { calls: 2 } };
    const t = negativeTrends(L(days), TODAY);
    expect(t[0].id).toBe("act-calls");
    expect(t[0].text).toContain("28 Kontaktversuche in den letzten 14 Tagen, davor 56");
    const calm: Days = {};
    for (const d of range(addDays(TODAY, -27), TODAY)) calm[d] = { counts: { calls: 4 } };
    expect(negativeTrends(L(calm), TODAY)).toEqual([]);
  });

  it("rankt Kanäle nach Terminen je 100 Versuche, erst ab 10 Versuchen", () => {
    const days = fill(10, { online: 10, calls: 2 }, { appointments: { calls: 1 } });
    const c = channelSuccess(L(days), TODAY);
    expect(c[0].id).toBe("calls");
    expect(c[0].per100).toBe(50);
    expect(c.find((x) => x.id === "ttv")!.per100).toBeNull();
  });
});

describe("Prognose und Zielrechner", () => {
  it("rechnet Monatsziele hoch und nennt das nötige Tempo", () => {
    const days: Days = { "2026-12-02": { counts: {}, appointments: { online: 3 } }, "2026-12-05": { counts: {}, appointments: { calls: 3 } } };
    const f = forecastMonth(L(days), { "2026-12": { appointments: 20, clients: 0, partners: 0, revenue: 0 } }, TODAY);
    expect(f).toHaveLength(1);
    expect(f[0].actual).toBe(6);
    expect(f[0].projected).toBeCloseTo(31);
    expect(f[0].onTrack).toBe(true);
    expect(f[0].reachDate).toBe("2026-12-20");
    expect(f[0].perDayNeeded).toBeCloseTo(14 / 25);
  });

  it("rechnet ein Umsatzziel rückwärts und kennzeichnet Annahmen", () => {
    const a = suggestAssumptions(L({}), [], TODAY);
    expect(a.revenuePerClient.source).toBe("default");
    const input: SimInput = {
      revenue: 10_000, workdays: 20, ...a,
      revenuePerClient: { value: 2500, source: "manual", basis: "eigene Angabe" },
    };
    const r = simulate(input, L({}), TODAY);
    expect(r.clients).toBe(4);
    expect(r.appointments).toBe(16); // 4 / 0,25
    expect(r.talks).toBe(54); // 16 / 0,3 = 53,3 → 54
    expect(r.contacts).toBe(270); // 54 / 0,2
    expect(r.perDay.contacts).toBe(13.5);
    expect(r.expected).toBeNull(); // kein Tempo ohne Daten
    expect(r.incomplete).toBe(false);
  });

  it("erkennt fehlende Annahmen statt durch null zu teilen", () => {
    const a = suggestAssumptions(L({}), [], TODAY);
    const r = simulate({ revenue: 5000, workdays: 20, ...a, closeRate: { value: 0, source: "manual", basis: "" } }, L({}), TODAY);
    expect(r.incomplete).toBe(true);
    expect(Number.isFinite(r.contacts)).toBe(true);
  });

  it("nimmt Quoten aus den eigenen Daten, sobald genug da ist", () => {
    const days = fill(30, { online: 20 }, { appointments: { online: 1 }, clients: 1, revenue: 3000 });
    const a = suggestAssumptions(L(days), [], TODAY);
    expect(a.revenuePerClient).toMatchObject({ value: 3000, source: "data" });
    expect(a.closeRate.source).toBe("data");
    expect(a.closeRate.value).toBe(1);
    const r = simulate({ revenue: 30_000, workdays: 20, ...a }, L(days), TODAY);
    expect(r.pace).toBe(20);
    expect(r.expected).not.toBeNull();
  });
});
