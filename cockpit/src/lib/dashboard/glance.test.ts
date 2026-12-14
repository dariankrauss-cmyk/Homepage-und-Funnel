import { describe, expect, it } from "vitest";
import type { Chain, ChainStep } from "../domain/chain";
import type { Forecast, Score, Scores } from "../domain/intelligence";
import type { Kurs, Stand } from "../domain/lage";
import type { SmartInsight } from "../domain/smart";
import {
  achievementsGlance, activityGlance, briefingGlance, chainGlance, followupGlance, forecastGlance, heatGlance,
  insightsGlance, kpisGlance, lageGlance, MAX_ROWS, radarGlance, recordsGlance, resultsGlance, scoresGlance,
  targetsGlance, todayGlance, toneOf, trendGlance,
} from "./glance";

const stand = (o: Partial<Stand> = {}): Stand => ({
  today: 0.75, done: 3, total: 4, rest: false, week: 0.6, weekPrev: 0.5, month: 0.55, monthPrev: null, streak: 2, started: true, ...o,
});
const kurs = (rows: Kurs["rows"] = []): Kurs => ({ rows, elapsed: 0.2, day: 6, days: 31 });
const none = new Set<string>();

describe("Kurzansicht: Farben und leere Werte", () => {
  it("färbt Erfüllung wie der Ring im Lagebild", () => {
    expect(toneOf(null)).toBe("neutral");
    expect(toneOf(0.2)).toBe("warn");
    expect(toneOf(0.5)).toBe("teal");
    expect(toneOf(1)).toBe("good");
    expect(toneOf(1.4)).toBe("good");
  });

  it("zeigt am Ruhetag „–“ und einen leeren Ring, nie 0 %", () => {
    const g = lageGlance(stand({ rest: true, today: null }), kurs());
    expect(g.value).toBe("–");
    expect(g.ring).toBeNull();
    expect(g.caption).toBe("Ruhetag");
    expect(g.tone).toBe("neutral");
  });

  it("nennt Zähler und Nenner der Tagesziele", () => {
    const g = lageGlance(stand(), kurs());
    expect(g.value).toBe("75 %");
    expect(g.ring).toBe(0.75);
    expect(g.caption).toBe("3 von 4 Zielen");
    expect(g.trend).toEqual({ cur: 0.6, prev: 0.5, label: "gegen Vorwoche" });
  });

  it("ohne Aufgaben heute: kein Wert und ein klarer Satz", () => {
    const g = lageGlance(stand({ today: null, done: 0, total: 0 }), kurs());
    expect(g.value).toBe("–");
    expect(g.caption).toBe("keine Ziele heute");
  });
});

describe("Kurzansicht: Lagebild", () => {
  it("zeigt Monatsziele mit Soll-Marke und Farbe nach Status", () => {
    const g = lageGlance(stand(), kurs([
      { key: "appointments", label: "Termine", actual: 3, goal: 12, due: 2.3, status: "im Plan" },
      { key: "revenue", label: "Umsatz", actual: 800, goal: 10000, due: 1935, status: "hinter Plan" },
      { key: "clients", label: "Mandanten", actual: 4, goal: 4, due: 0.8, status: "erreicht" },
    ]));
    expect(g.rows).toEqual([
      { label: "Termine", value: "3 / 12", p: 0.25, mark: 0.2, tone: "teal" },
      { label: "Umsatz", value: "800 € / 10.000 €", p: 0.08, mark: 0.2, tone: "warn" },
      { label: "Mandanten", value: "4 / 4", p: 1, mark: 0.2, tone: "good" },
    ]);
  });

  it("ohne Monatsziel: Woche und Monat als Balken", () => {
    const g = lageGlance(stand({ month: null }), kurs());
    expect(g.rows).toEqual([
      { label: "Woche", value: "60 %", p: 0.6, tone: "teal" },
      { label: "Monat", value: "–", p: null, tone: "neutral" },
    ]);
  });
});

describe("Kurzansicht: Wiedervorlagen", () => {
  const today = "2026-12-06";
  it("zählt fällige, nennt überfällige und färbt danach", () => {
    const g = followupGlance([
      { id: "a", name: "Mara Beispiel", followUp: "2026-12-01" },
      { id: "b", name: "Jonas Muster", followUp: today },
    ], today);
    expect(g.value).toBe("2");
    expect(g.caption).toBe("1 überfällig");
    expect(g.tone).toBe("crit");
    expect(g.rows?.[0]).toEqual({ label: "Mara Beispiel", value: "seit 1. Dez", tone: "crit" });
    expect(g.rows?.[1]).toEqual({ label: "Jonas Muster", value: "heute", tone: "warn" });
  });

  it("ohne Fälliges: grün und „nichts fällig“", () => {
    const g = followupGlance([], today);
    expect(g).toMatchObject({ value: "0", tone: "good", caption: "nichts fällig", rows: [] });
  });

  it("zeigt höchstens vier Namen", () => {
    const due = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: `Kontakt ${i}`, followUp: today }));
    expect(followupGlance(due, today).rows).toHaveLength(MAX_ROWS);
    expect(followupGlance(due, today).caption).toBe("heute fällig");
  });
});

describe("Kurzansicht: Verlauf, Serie, Erkenntnisse", () => {
  it("übernimmt die Punkte des Zeitraums und den fairen Vergleich", () => {
    const g = trendGlance([0.5, null, 1], 0.75, { cur: 0.75, prev: 0.6, label: "gegen Vorwoche" }, "Diese Woche");
    expect(g).toMatchObject({ value: "75 %", tone: "teal", caption: "Diese Woche", spark: [0.5, null, 1] });
    expect(trendGlance([], null, { cur: null, prev: null, label: "" }, "Diese Woche").value).toBe("–");
  });

  it("nennt die Serie in Tagen, Einzahl und Mehrzahl", () => {
    expect(heatGlance(1, []).unit).toBe("Tag");
    expect(heatGlance(5, []).unit).toBe("Tage");
    expect(heatGlance(0, []).tone).toBe("neutral");
  });

  it("färbt Erkenntnisse nach der wichtigsten und zählt, was zu beachten ist", () => {
    const i = (id: string, tone: SmartInsight["tone"]): SmartInsight => ({ id, kind: "trend", tone, title: id, text: "", evidence: "beleg", basis: "", weight: 1 });
    const g = insightsGlance([i("A", "warn"), i("B", "good"), i("C", "bad"), i("D", "info")]);
    expect(g.value).toBe("4");
    expect(g.tone).toBe("crit");
    expect(g.caption).toBe("2 zu beachten · 1 positiv");
    expect(g.rows?.map((r) => r.tone)).toEqual(["warn", "good", "crit", "teal"]);
    expect(insightsGlance([]).caption).toBe("noch keine");
    expect(insightsGlance([i("X", "info")]).caption).toBe("Hinweis");
  });
});

describe("Kurzansicht: Kette", () => {
  const step = (key: ChainStep["key"], label: string, value: number | null): ChainStep => ({
    key, label, value, rate: null, base: null, rateLabel: "", rateBasis: "", baseBasis: "", gap: null, gapEur: null, gapWhy: "", source: "tag",
  });
  it("zeichnet einen Trichter zur ersten Stufe und markiert das größte Potenzial", () => {
    const c: Chain = {
      steps: [step("attempts", "Kontaktversuche", 80), step("responses", "Rückmeldungen", null), step("appointments", "Termine", 8), step("clients", "Mandanten", 2), step("revenue", "Umsatz", 4200)],
      leak: "appointments", viaResponses: false, note: null, activityTarget: 100,
    };
    const g = chainGlance(c);
    expect(g.value).toBe("4.200 €");
    expect(g.rows).toEqual([
      { label: "Kontaktversuche", value: "80", p: 1, tone: "teal" },
      { label: "Rückmeldungen", value: "–", p: null, tone: "teal" },
      { label: "Termine", value: "8", p: 0.1, tone: "warn" },
      { label: "Mandanten", value: "2", p: 0.025, tone: "gold" },
    ]);
  });
});

describe("Kurzansicht: Kennzahlen", () => {
  it("lässt ausgeblendete Kennzahlen weg", () => {
    const g = kpisGlance(stand(), 1.1, new Set(["perf-month", "best"]));
    expect(g.rows?.map((r) => r.label)).toEqual(["Woche", "Erfolgsserie"]);
    expect(g.rows?.[1].value).toBe("2 Tage");
  });

  it("Aktivität: Balken im Verhältnis zum stärksten Kanal", () => {
    const act = { online: 10, offline: 5, ttv: 0, calls: 20, total: 35 };
    const g = activityGlance(act, { cur: act, prev: { ...act, total: 28 }, label: "gegen Vorwoche" }, none);
    expect(g.value).toBe("35");
    expect(g.rows?.map((r) => r.p)).toEqual([0.5, 0.25, 0, 1]);
    expect(g.trend).toEqual({ cur: 35, prev: 28, label: "gegen Vorwoche" });
    expect(activityGlance({ ...act, online: 0, offline: 0, calls: 0, total: 0 }, { cur: act, prev: act, label: "" }, none).rows?.every((r) => r.p === 0)).toBe(true);
  });

  it("Ergebnisse: Umsatz vorn, ohne Umsatz die Termine", () => {
    const out = { appointments: 6, clients: 2, partners: 1, revenue: 3500, byChannel: { online: 0, offline: 0, ttv: 0, calls: 0 } };
    const cmp = { cur: out, prev: { ...out, revenue: 3000, appointments: 3 }, label: "gegen Vorwoche" };
    const g = resultsGlance(out, cmp, 4, none);
    expect(g).toMatchObject({ value: "3.500 €", caption: "Umsatz", trend: { cur: 3500, prev: 3000 } });
    expect(g.rows?.map((r) => `${r.label} ${r.value}`)).toEqual(["Termine 6", "Mandanten 2", "Partner 1", "Follow-ups 4"]);
    const h = resultsGlance(out, cmp, 4, new Set(["revenue", "partners"]));
    expect(h).toMatchObject({ value: "6", caption: "Termine", trend: { cur: 6, prev: 3 } });
    expect(h.rows?.map((r) => r.label)).toEqual(["Mandanten", "Follow-ups"]);
  });

  it("Tageszielerreichung: Input, Personal, Output; ohne Wert leer", () => {
    const g = todayGlance(stand(), { input: 0.8, personal: null, output: 0.3 });
    expect(g.rows?.map((r) => [r.label, r.value, r.p])).toEqual([["Input", "80 %", 0.8], ["Personal", "–", null], ["Output", "30 %", 0.3]]);
  });
});

describe("Kurzansicht: Scores, Prognose, Rekorde, Soll-Ist", () => {
  const sc = (value: number | null): Score => ({ value, days: 20, def: "" });
  it("Scores: Ring aus 100, Teile mit Zähler und Nenner", () => {
    const s: Scores = { performance: sc(72), business: sc(80), personal: sc(null), discipline: sc(60), consistency: sc(55) };
    const g = scoresGlance(s);
    expect(g).toMatchObject({ value: "72", ring: 0.72, caption: "Performance-Score" });
    expect(g.rows?.map((r) => r.value)).toEqual(["80 / 100", "–", "60 / 100", "55 / 100"]);
    expect(scoresGlance({ ...s, performance: sc(null) })).toMatchObject({ value: "–", ring: null, tone: "neutral" });
  });

  it("Prognose: Ziele auf Kurs als Bruch und Ring", () => {
    const f = (key: Forecast["key"], label: string, goal: number, projected: number, onTrack: boolean): Forecast =>
      ({ key, label, goal, actual: 0, projected, perDayNeeded: 0, onTrack, reachDate: null, def: "" });
    const g = forecastGlance([f("appointments", "Termine", 12, 14.4, true), f("revenue", "Umsatz", 10000, 6200.4, false)]);
    expect(g).toMatchObject({ value: "1/2", ring: 0.5, tone: "teal", caption: "auf Kurs" });
    expect(g.rows?.[1]).toMatchObject({ label: "Umsatz", value: "6.200 € / 10.000 €", tone: "warn" });
    expect(g.rows?.[1].p).toBeCloseTo(0.62);
    expect(forecastGlance([])).toMatchObject({ value: "–", ring: null, caption: "keine Monatsziele" });
  });

  it("Rekorde: erster Rekord vorn, ohne Rekord „–“", () => {
    expect(recordsGlance([{ id: "a", label: "Bester Tag", value: "112 %", when: "1. Dez", date: "2026-12-01" }])).toMatchObject({ value: "112 %", caption: "Bester Tag", rows: [] });
    const two = recordsGlance([
      { id: "a", label: "Bester Tag", value: "112 %", when: "1. Dez", date: "2026-12-01" },
      { id: "b", label: "Beste Woche", value: "94 %", when: "KW 47", date: "2026-11-16" },
    ]);
    expect(two.rows?.map((r) => `${r.label} ${r.value}`)).toEqual(["Beste Woche 94 %"]);
    expect(recordsGlance([])).toMatchObject({ value: "–", caption: "noch keine Rekorde" });
  });

  it("Soll-Ist: Aufgaben im Soll gezählt, größter Rückstand zuerst", () => {
    const g = targetsGlance([
      { id: "a", name: "Calls", actual: 30, target: 30 },
      { id: "b", name: "Posts", actual: 2, target: 10 },
      { id: "c", name: "Sport", actual: 3, target: 5 },
      { id: "d", name: "Ohne Soll", actual: 4, target: 0 },
    ]);
    expect(g).toMatchObject({ value: "1/3", caption: "Aufgaben im Soll" });
    expect(g.ring).toBeCloseTo(1 / 3);
    expect(g.rows?.map((r) => r.label)).toEqual(["Posts", "Sport", "Calls"]);
    expect(targetsGlance([])).toMatchObject({ value: "–", ring: null });
  });
});

describe("Kurzansicht: Bereiche, Briefing, Erfolge", () => {
  it("Netz mit allen Achsen, ohne Daten neutral", () => {
    const axes = [
      { id: "business" as const, label: "Business", cur: 0.8, prev: 0.6, basis: "" },
      { id: "output" as const, label: "Output", cur: null, prev: null, basis: "" },
    ];
    const g = radarGlance(axes);
    expect(g.radar).toEqual({ labels: ["Business", "Output"], cur: [0.8, null], prev: [0.6, null] });
    expect(g.value).toBe("");
    expect(radarGlance(axes.map((a) => ({ ...a, cur: null }))).caption).toBe("noch keine Daten");
  });

  it("Briefing: Prioritäten gezählt und nummeriert", () => {
    const g = briefingGlance([
      { id: "1", title: "Wiedervorlagen erledigen", why: "", href: "/", score: 3 },
      { id: "2", title: "Calls", why: "", href: "/", score: 2 },
    ]);
    expect(g).toMatchObject({ value: "2", caption: "Prioritäten heute" });
    expect(g.rows?.map((r) => r.label)).toEqual(["1. Wiedervorlagen erledigen", "2. Calls"]);
    expect(briefingGlance([]).caption).toBe("alles erledigt");
  });

  it("Erfolge: Stufe mit Fortschritt, Challenge und Meilensteine als Bruch", () => {
    const lv = { index: 1, name: "Aufbau", points: 12, next: { name: "Routine", at: 30 }, progress: 0.4, def: "" };
    const ch = { channel: "calls" as const, title: "Calls steigern", target: 20, done: 5, progress: 0.25, def: "" };
    const g = achievementsGlance(lv, ch, [{ id: "a", name: "A", done: true, detail: "" }, { id: "b", name: "B", done: false, detail: "" }]);
    expect(g).toMatchObject({ value: "2", ring: 0.4, caption: "Stufe · Aufbau" });
    expect(g.rows?.map((r) => r.value)).toEqual(["5 / 20", "1 / 2", "12 / 30"]);
    expect(achievementsGlance({ ...lv, next: null, progress: 1 }, null, []).ring).toBe(1);
  });
});
