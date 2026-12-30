import { describe, expect, it } from "vitest";
import { addDays, range } from "./dates";
import {
  channelSuccess, compare, consistencyIndex, countedDays, disciplineIndex, fmtPerDay, forecastMonth, longestStreak,
  levers, missingAssumptions, negativeTrends, normalizeOverrides, personalScore, records, scores, simSteps, simulate,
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
const L = (days: Days, closing?: Ledger["closing"]): Ledger => ({ versions, days, closing });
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
    const a = suggestAssumptions(L({}), TODAY);
    expect(a.revenuePerClient.source).toBe("default");
    // Ohne erfasste Rückmeldungen geht die Rechnung direkt über die Terminquote.
    expect(a.viaResponses).toBe(false);
    const input: SimInput = {
      revenue: 10_000, workdays: 20, ...a,
      revenuePerClient: { value: 2500, source: "manual", basis: "eigene Angabe" },
    };
    const r = simulate(input, L({}), TODAY);
    expect(r.clients).toBe(4);
    expect(r.appointments).toBe(16); // 4 / 0,25
    expect(r.talks).toBeNull();
    expect(r.contacts).toBe(267); // 16 / 0,06 = 266,7 → 267
    expect(r.perDay.contacts).toBeCloseTo(13.35, 5);
    expect(r.expected).toBeNull(); // kein Tempo ohne Daten
    expect(r.incomplete).toBe(false);

    // Über Rückmeldungen: Startwerte 30 % und 20 %, also 16 → 54 → 270.
    const via = simulate({ ...input, viaResponses: true }, L({}), TODAY);
    expect(via.talks).toBe(54);
    expect(via.contacts).toBe(270);
    expect(via.perDay.talks).toBeCloseTo(2.7, 5);
  });

  it("erkennt fehlende Annahmen statt durch null zu teilen", () => {
    const a = suggestAssumptions(L({}), TODAY);
    const r = simulate({ revenue: 5000, workdays: 20, ...a, closeRate: { value: 0, source: "manual", basis: "" } }, L({}), TODAY);
    expect(r.incomplete).toBe(true);
    expect(Number.isFinite(r.contacts)).toBe(true);
  });

  it("nimmt Quoten aus den eigenen Daten, dieselben wie die Leistungskette", () => {
    const days = fill(30, { online: 20 }, { appointments: { online: 1 }, clients: 1, revenue: 3000 });
    const a = suggestAssumptions(L(days), TODAY);
    expect(a.revenuePerClient).toMatchObject({ value: 3000, source: "data" });
    expect(a.closeRate).toMatchObject({ value: 1, source: "data", basis: "Mandanten: 30 aus 30 Terminen (90 Tage)" });
    expect(a.revenuePerClient.basis).toBe("90.000 € Umsatz, Mandanten: 30 (12 Monate)");
    // Mit eigenem Begriff fürs erste Abschlussfeld
    const own = suggestAssumptions(L(days, { names: { clients: "Kunden" }, extra: [], removed: [] }), TODAY);
    expect(own.closeRate.basis).toBe("Kunden: 30 aus 30 Terminen (90 Tage)");
    // Terminquote je Kontaktversuch aus dem Tagesprotokoll: 30 aus 600.
    expect(a.apptRate).toMatchObject({ value: 0.05, source: "data", basis: "30 Termine aus 600 Kontaktversuchen (90 Tage)" });
    expect(a.talkRate.source).toBe("default");
    expect(a.talkRate.basis).toMatch(/Rückmeldungen sind nicht erfasst\. Zähl sie in der Tagesplanung/);
    const r = simulate({ revenue: 30_000, workdays: 20, ...a }, L(days), TODAY);
    // 10 Abschlüsse, 10 Termine, 200 Kontaktversuche, 10 pro Tag; Tempo 20 pro Tag.
    expect(r.contacts).toBe(200);
    expect(r.pace).toBe(20);
    expect(r.expected).toBe(2);
  });

  it("rechnet über Rückmeldungen, sobald genug davon gezählt sind", () => {
    // 60 Kontaktversuche, 12 Rückmeldungen und 6 Termine in 90 Tagen.
    const days = fill(6, { online: 10 }, { appointments: { online: 1 }, responses: 2 });
    const a = suggestAssumptions(L(days), TODAY);
    expect(a.viaResponses).toBe(true);
    expect(a.talkRate).toMatchObject({ value: 0.2, source: "data", basis: "12 Rückmeldungen aus 60 Kontaktversuchen (90 Tage)" });
    expect(a.apptPerTalk).toMatchObject({ value: 0.5, source: "data", basis: "6 Termine aus 12 Rückmeldungen (90 Tage)" });
    // Beide Wege ergeben dieselbe Terminquote je Kontaktversuch: 20 % × 50 % = 10 % = 6 aus 60.
    expect(a.apptRate.value).toBeCloseTo(a.talkRate.value * a.apptPerTalk.value, 9);
  });

  it("rechnet nicht über Rückmeldungen, wenn weniger gezählt sind als Termine", () => {
    const days = fill(10, { online: 10 }, { appointments: { online: 1 } });
    days[TODAY] = { ...days[TODAY], responses: 6 };
    const a = suggestAssumptions(L(days), TODAY);
    expect(a.viaResponses).toBe(false);
    expect(a.talkRate.source).toBe("default");
    expect(a.talkRate.basis).toMatch(/nicht weniger Rückmeldungen als Termine/);
  });

  it("nennt die Hebel, wenn das Tempo nicht reicht", () => {
    const days = fill(10, { online: 10 });
    const a = suggestAssumptions(L(days), TODAY);
    const input: SimInput = {
      revenue: 10_000, workdays: 20, ...a,
      revenuePerClient: { value: 2500, source: "manual", basis: "" },
      closeRate: { value: 0.5, source: "manual", basis: "" },
      apptRate: { value: 0.02, source: "manual", basis: "" },
    };
    const r = simulate(input, L(days), TODAY);
    // 4 Abschlüsse, 8 Termine, 400 Kontaktversuche: 20 pro Tag, Tempo 10, Faktor 2.
    expect(r.perDay.contacts).toBe(20);
    expect(r.pace).toBe(10);
    expect(levers(input, r)).toEqual([
      { key: "pace", label: "Kontaktversuche pro Arbeitstag", from: "10", to: "20" },
      { key: "revenuePerClient", label: "Umsatz je Abschluss", from: "2.500 €", to: "5.000 €" },
      { key: "closeRate", label: "Abschlussquote", from: "50 %", to: "100 %" },
      { key: "apptRate", label: "Terminquote", from: "2 %", to: "4 %" },
    ]);
    // Eine Quote über 100 % fällt als Hebel weg.
    const high = { ...input, closeRate: { value: 0.6, source: "manual" as const, basis: "" } };
    expect(levers(high, simulate(high, L(days), TODAY)).map((l) => l.key)).not.toContain("closeRate");
    // Reicht das Tempo, gibt es keine Hebel.
    const easy = { ...input, revenue: 2500 };
    expect(levers(easy, simulate(easy, L(days), TODAY))).toEqual([]);
  });
});

describe("Zielrechner: Annahmen und Rechenweg", () => {
  const base = (): SimInput => ({ revenue: 10_000, workdays: 20, ...suggestAssumptions(L({}), TODAY) });

  it("zählt Arbeitstage Montag bis Freitag ohne markierte Ruhetage", () => {
    expect(workdaysIn({}, 2026, 11)).toEqual({ value: 23, basis: "Montag bis Freitag in diesem Monat." });
    // 24.12. ist ein Donnerstag, 26.12. ein Samstag und zählt ohnehin nicht.
    const days: Days = { "2026-12-24": { counts: {}, rest: true }, "2026-12-26": { counts: {}, rest: true } };
    const w = workdaysIn(days, 2026, 11);
    expect(w.value).toBe(22);
    expect(w.basis).toBe("Montag bis Freitag (23), ohne 1 markierten Ruhetag.");
  });

  it("lässt nur gültige eigene Annahmen zu", () => {
    expect(normalizeOverrides({ revenuePerClient: 3000, closeRate: 0.4, apptPerTalk: 1.5, talkRate: 0, apptRate: 0.08, extra: 2 }))
      .toEqual({ revenuePerClient: 3000, closeRate: 0.4, apptRate: 0.08 });
    expect(normalizeOverrides({ revenuePerClient: "3000", closeRate: -0.1, talkRate: Number.NaN })).toEqual({});
    expect(normalizeOverrides(null)).toEqual({});
    expect(normalizeOverrides({ revenuePerClient: 1e9 })).toEqual({});
  });

  it("kennzeichnet eigene Annahmen und nennt den Vorschlag", () => {
    const s = suggestAssumptions(L({}), TODAY);
    const a = withOverrides(s, { closeRate: 0.5 });
    expect(a.closeRate).toEqual({ value: 0.5, source: "manual", basis: "Von dir eingegeben. Der Startwert ist 25 %." });
    expect(a.revenuePerClient).toEqual(s.revenuePerClient);

    const days = fill(30, { online: 20 }, { appointments: { online: 1 }, clients: 1, revenue: 3000 });
    const fromData = withOverrides(suggestAssumptions(L(days), TODAY), { revenuePerClient: 4000 });
    expect(fromData.revenuePerClient.basis).toBe("Von dir eingegeben. Deine Daten ergeben 3.000 €.");
  });

  it("zeigt jeden Schritt mit eingesetzten Zahlen", () => {
    const input = base();
    const steps = simSteps(input, simulate(input, L({}), TODAY));
    expect(steps.map((x) => x.formula)).toEqual([
      "10.000 € ÷ 2.500 € je Abschluss = 4",
      "4 Abschlüsse ÷ 25 % Abschlussquote = 16",
      "16 Termine ÷ 6 % Terminquote = 266,7, aufgerundet 267",
    ]);
    const via = { ...input, viaResponses: true };
    expect(simSteps(via, simulate(via, L({}), TODAY)).map((x) => x.formula).slice(2)).toEqual([
      "16 Termine ÷ 30 % Terminquote je Rückmeldung = 53,3, aufgerundet 54",
      "54 Rückmeldungen ÷ 20 % Rückmeldequote = 270",
    ]);
  });

  it("rundet ohne Rechenfehler des Computers auf", () => {
    // 21 ÷ 0,7 ergibt im Rechner 30,000…04; das sind trotzdem 30 Termine, nicht 31.
    const input: SimInput = { ...base(), revenue: 21 * 2500, closeRate: { value: 0.7, source: "manual", basis: "" } };
    const r = simulate(input, L({}), TODAY);
    expect(r.clients).toBe(21);
    expect(r.appointments).toBe(30);
    expect(simSteps(input, r)[1].formula).toBe("21 Abschlüsse ÷ 70 % Abschlussquote = 30");
  });

  it("nennt die Annahmen, die 0 sind, und teilt nie durch 0", () => {
    const input: SimInput = { ...base(), viaResponses: true, talkRate: { value: 0, source: "data", basis: "" } };
    expect(missingAssumptions(input)).toEqual(["talkRate"]);
    const r = simulate(input, L({}), TODAY);
    expect(r.incomplete).toBe(true);
    expect(r.contacts).toBe(0);
    expect(simSteps(input, r)[3].formula).toBe("54 Rückmeldungen ÷ 0 % Rückmeldequote = 0");
    expect(missingAssumptions(base())).toEqual([]);
    // Auf dem direkten Weg zählt die Rückmeldequote nicht mit.
    expect(missingAssumptions({ ...input, viaResponses: false })).toEqual([]);
  });

  it("deckelt eine Abschlussquote aus den Daten bei 100 %", () => {
    // Mehr Abschlüsse als Termine (Abschlüsse ohne erfassten Termin): Quote bleibt 1.
    const days = fill(20, { online: 5 }, { appointments: { online: 1 }, clients: 2 });
    expect(suggestAssumptions(L(days), TODAY).closeRate.value).toBe(1);
  });
});
