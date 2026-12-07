import { describe, expect, it } from "vitest";
import { addDays, range } from "./dates";
import {
  channelSuccess, compare, consistencyIndex, countedDays, disciplineIndex, fmtPerDay, forecastMonth, longestStreak,
  missingAssumptions, negativeTrends, normalizeOverrides, personalScore, records, scores, simSteps, simulate,
  suggestAssumptions, withOverrides, workdaysIn, type SimInput,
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

  it("nennt kleine Tempi mit einer Stelle statt „0 pro Tag“", () => {
    const days: Days = { "2026-12-03": { counts: {}, clients: 1 } };
    const f = forecastMonth(L(days), { "2026-12": { appointments: 0, clients: 5, partners: 0, revenue: 0 } }, TODAY);
    // 1 Mandant in 6 Tagen: 0,17 pro Tag; nötig sind 4 in 25 Tagen, also 0,16, aufgerundet 0,2.
    expect(f[0].def).toBe("Bisher 1 in 6 Tagen, also 0,2 pro Tag. Hochgerechnet auf 31 Tage: 5.");
    expect(fmtPerDay("clients", f[0].perDayNeeded, true)).toBe("0,2");
    expect(fmtPerDay("clients", 0.5, true)).toBe("0,5");
    expect(fmtPerDay("revenue", 312.2, true)).toBe("313 €");
    expect(fmtPerDay("revenue", 312.2)).toBe("312 €");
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

describe("Zielrechner: Annahmen und Rechenweg", () => {
  const base = (): SimInput => ({ revenue: 10_000, workdays: 20, ...suggestAssumptions(L({}), [], TODAY) });

  it("zählt Arbeitstage Montag bis Freitag ohne markierte Ruhetage", () => {
    expect(workdaysIn({}, 2026, 11)).toEqual({ value: 23, basis: "Montag bis Freitag in diesem Monat." });
    // 24.12. ist ein Donnerstag, 26.12. ein Samstag und zählt ohnehin nicht.
    const days: Days = { "2026-12-24": { counts: {}, rest: true }, "2026-12-26": { counts: {}, rest: true } };
    const w = workdaysIn(days, 2026, 11);
    expect(w.value).toBe(22);
    expect(w.basis).toBe("Montag bis Freitag (23), ohne 1 markierten Ruhetag.");
  });

  it("lässt nur gültige eigene Annahmen zu", () => {
    expect(normalizeOverrides({ revenuePerClient: 3000, closeRate: 0.4, apptPerTalk: 1.5, talkRate: 0, extra: 2 })).toEqual({ revenuePerClient: 3000, closeRate: 0.4 });
    expect(normalizeOverrides({ revenuePerClient: "3000", closeRate: -0.1, talkRate: Number.NaN })).toEqual({});
    expect(normalizeOverrides(null)).toEqual({});
    expect(normalizeOverrides({ revenuePerClient: 1e9 })).toEqual({});
  });

  it("kennzeichnet eigene Annahmen und nennt den Vorschlag", () => {
    const s = suggestAssumptions(L({}), [], TODAY);
    const a = withOverrides(s, { closeRate: 0.5 });
    expect(a.closeRate).toEqual({ value: 0.5, source: "manual", basis: "Von dir eingegeben. Der Startwert ist 25 %." });
    expect(a.revenuePerClient).toEqual(s.revenuePerClient);

    const days = fill(30, { online: 20 }, { appointments: { online: 1 }, clients: 1, revenue: 3000 });
    const fromData = withOverrides(suggestAssumptions(L(days), [], TODAY), { revenuePerClient: 4000 });
    expect(fromData.revenuePerClient.basis).toBe("Von dir eingegeben. Deine Daten ergeben 3.000 €.");
  });

  it("zeigt jeden Schritt mit eingesetzten Zahlen", () => {
    const input = base();
    const steps = simSteps(input, simulate(input, L({}), TODAY));
    expect(steps.map((x) => x.formula)).toEqual([
      "10.000 € ÷ 2.500 € je Mandant = 4",
      "4 Mandanten ÷ 25 % Abschlussquote = 16",
      "16 Termine ÷ 30 % Terminquote = 53,3, aufgerundet 54",
      "54 Gespräche ÷ 20 % Gesprächsquote = 270",
    ]);
  });

  it("rundet ohne Rechenfehler des Computers auf", () => {
    // 21 ÷ 0,7 ergibt im Rechner 30,000…04; das sind trotzdem 30 Termine, nicht 31.
    const input: SimInput = { ...base(), revenue: 21 * 2500, closeRate: { value: 0.7, source: "manual", basis: "" } };
    const r = simulate(input, L({}), TODAY);
    expect(r.clients).toBe(21);
    expect(r.appointments).toBe(30);
    expect(simSteps(input, r)[1].formula).toBe("21 Mandanten ÷ 70 % Abschlussquote = 30");
  });

  it("nennt die Annahmen, die 0 sind, und teilt nie durch 0", () => {
    const input: SimInput = { ...base(), talkRate: { value: 0, source: "data", basis: "" } };
    expect(missingAssumptions(input)).toEqual(["talkRate"]);
    const r = simulate(input, L({}), TODAY);
    expect(r.incomplete).toBe(true);
    expect(r.contacts).toBe(0);
    expect(simSteps(input, r)[3].formula).toBe("54 Gespräche ÷ 0 % Gesprächsquote = 0");
    expect(missingAssumptions(base())).toEqual([]);
  });

  it("deckelt eine Abschlussquote aus den Daten bei 100 %", () => {
    // Mehr Mandanten als Termine (Mandanten ohne erfassten Termin): Quote bleibt 1.
    const days = fill(20, { online: 5 }, { appointments: { online: 1 }, clients: 2 });
    expect(suggestAssumptions(L(days), [], TODAY).closeRate.value).toBe(1);
  });
});
