import { describe, expect, it } from "vitest";
import {
  campaignRows, clickRows, countText, countryName, FUNNEL_MIN, leadsByForm, level, monthGrid, monthSummary, pageRows, perDay,
  periodFor, shares, sourceName, sumDays, websiteFunnels, websiteKpis, websiteSeries, yearMonths, type DayStat, type WebsiteData,
} from "./website";
import { addDays, range } from "./dates";

const TODAY = "2026-12-06";
const d = (v: number, e: number, l = 0, k = 0): DayStat => ({ v, e, l, k });

function data(over: Partial<WebsiteData> = {}): WebsiteData {
  const p = periodFor("7", TODAY);
  return { from: p.from, to: p.to, since: p.since, first: "2026-01-01", days: {}, totals: {}, ...over };
}

describe("Zeiträume", () => {
  it("rechnet bis heute und davor einen gleich langen Vorzeitraum", () => {
    expect(periodFor("7", TODAY)).toEqual({ from: "2026-11-30", to: TODAY, since: "2026-11-23", days: 7 });
    expect(periodFor("30", TODAY)).toMatchObject({ from: "2026-11-07", since: "2026-10-08" });
    // 12 Monate = 52 volle Wochen
    expect(periodFor("364", TODAY)).toMatchObject({ from: "2025-12-08", since: "2024-12-09", days: 364 });
  });

  it("summiert nur Tage im Zeitraum", () => {
    const days = { "2026-11-29": d(5, 2), "2026-11-30": d(10, 4, 1), "2026-12-06": d(3, 1, 0, 1) };
    expect(sumDays(days, "2026-11-30", TODAY)).toEqual(d(13, 5, 1, 1));
  });
});

describe("Kennzahlen", () => {
  it("vergleicht mit dem Vorzeitraum und rechnet die Anfragequote offen", () => {
    const k = websiteKpis(data({ days: { "2026-11-25": d(40, 20, 1), "2026-12-01": d(90, 40, 2, 1), "2026-12-05": d(30, 10, 1) } }));
    expect(k.cur).toEqual(d(120, 50, 3, 1));
    expect(k.prev).toEqual(d(40, 20, 1));
    expect(k.quote).toBeCloseTo(0.06);
    expect(k.prevQuote).toBeCloseTo(0.05);
    expect(k.countedFrom).toBeNull();
  });

  it("ohne vollständig gezählten Vorzeitraum gibt es keinen Vergleich statt einer erfundenen Null", () => {
    const k = websiteKpis(data({ first: "2026-12-02", days: { "2026-12-02": d(10, 5) } }));
    expect(k.prev).toBeNull();
    expect(k.prevQuote).toBeNull();
    expect(k.countedFrom).toBe("2026-12-02");
    expect(k.quote).toBe(0);
  });

  it("ohne Besuche ist die Quote leer, nicht 0 %", () => {
    expect(websiteKpis(data({ first: null })).quote).toBeNull();
  });
});

describe("Verlauf", () => {
  it("bis 90 Tage je Tag, mit Vorzeitraum an gleicher Stelle", () => {
    const s = websiteSeries(data({ days: { "2026-11-30": d(10, 4), "2026-11-23": d(8, 3), [TODAY]: d(2, 1) } }));
    expect(s.unit).toBe("day");
    expect(s.points).toHaveLength(7);
    expect(s.points[0]).toMatchObject({ k: "30. Nov", start: "2026-11-30", range: "30. Nov", prevRange: "23. Nov", cur: d(10, 4), prev: d(8, 3) });
    expect(s.points[6]).toMatchObject({ k: "6. Dez", cur: d(2, 1), prev: d(0, 0) });
  });

  it("vor dem ersten Zählen kein Wert", () => {
    const s = websiteSeries(data({ first: "2026-12-04", days: { "2026-12-04": d(4, 2) } }));
    expect(s.points.map((p) => (p.cur ? p.cur.e : null))).toEqual([null, null, null, null, 2, 0, 0]);
    expect(s.points.every((p) => p.prev === null)).toBe(true);
    // Der Vorzeitraum liegt im abgefragten Bereich, wurde aber nicht gezählt: Zeitraum ja, Wert nein.
    expect(s.points[0].prevRange).toBe("23. Nov");
  });

  it("12 Monate in 52 vollen Wochen bis heute", () => {
    const p = periodFor("364", TODAY);
    const days = Object.fromEntries(range(p.since, TODAY).map((x) => [x, d(2, 1)]));
    const s = websiteSeries({ ...data(), ...p, first: "2024-01-01", days });
    expect(s.unit).toBe("week");
    expect(s.points).toHaveLength(52);
    expect(s.points[51]).toMatchObject({ range: "30. Nov – 6. Dez", prevRange: "1. Dez – 7. Dez", cur: d(14, 7), prev: d(14, 7) });
    expect(s.points[0].range).toBe("8. Dez – 14. Dez");
    expect(s.points[0].start).toBe("2025-12-08");
  });

  it("eine erst teilweise gezählte Woche bleibt leer statt wie ein Einbruch auszusehen", () => {
    const p = periodFor("364", TODAY);
    const s = websiteSeries({ ...data(), ...p, first: "2026-11-27", days: { "2026-11-27": d(9, 9) } });
    expect(s.points[50].cur).toBeNull();
    expect(s.points[51].cur).toEqual(d(0, 0));
  });

  it("Mengenwörter", () => {
    expect(countText(1, "e")).toBe("1 Besuch");
    expect(countText(1234, "v")).toBe("1.234 Seitenaufrufe");
    expect(countText(0, "l")).toBe("0 Anfragen");
  });
});

describe("Funnels", () => {
  const totals: WebsiteData["totals"] = {
    view: { "/termin/": 200, "/termin/danke/": 10, "/leitfaden/": 100, "/leitfaden/danke/": 30, "/finanz-check/": 50 },
    event: {
      "termin:start": 60, "termin:anfrage": 12, "termin:kalender": 7,
      "leitfaden:start": 40, "leitfaden:anfrage": 25, "danke:termin": 6,
      "finanz-check:frage1": 40, "finanz-check:frage2": 38, "finanz-check:frage3": 30, "finanz-check:frage4": 29,
      "finanz-check:frage5": 29, "finanz-check:start": 12, "finanz-check:anfrage": 6,
    },
  };

  it("Stufen mit Anteil an der Stufe davor und am Start, Engpass mit dem kleinsten Anteil", () => {
    const [termin, leitfaden, check] = websiteFunnels(totals);
    expect(termin.steps.map((s) => s.value)).toEqual([200, 60, 12]);
    expect(termin.steps[1]).toMatchObject({ fromPrev: 0.3, fromStart: 0.3, lost: 140 });
    expect(termin.steps[2].fromPrev).toBeCloseTo(0.2);
    expect(termin.bottleneck).toBe(2);
    expect(termin.after).toEqual({ label: "Kalender geöffnet", value: 7, base: 10, baseLabel: "Aufrufen der Danke-Seite", rate: 0.7 });
    expect(leitfaden.bottleneck).toBe(1);
    expect(leitfaden.after?.rate).toBeCloseTo(0.2);
    expect(check.steps).toHaveLength(8);
    expect(check.steps[5]).toMatchObject({ label: "Ergebnis gesehen", value: 29 });
    // Frage 5 → Formular: 12 / 29 ist kleiner als 6 / 12 (davor nur 12 Fälle, unter FUNNEL_MIN)
    expect(check.bottleneck).toBe(6);
  });

  it(`Engpass erst ab ${FUNNEL_MIN} Fällen auf der Stufe davor, ohne Daten keine Anteile`, () => {
    const [termin] = websiteFunnels({ view: { "/termin/": FUNNEL_MIN - 1 }, event: { "termin:start": 1 } });
    expect(termin.bottleneck).toBeNull();
    const [leer] = websiteFunnels({});
    expect(leer.steps.map((s) => [s.value, s.fromPrev, s.fromStart])).toEqual([[0, null, null], [0, null, null], [0, null, null]]);
    expect(leer.after?.rate).toBeNull();
  });

  it("Anfragen je Formular", () => {
    expect(leadsByForm(totals)).toEqual({ termin: 12, leitfaden: 25, "finanz-check": 6 });
  });
});

describe("Tabellen", () => {
  it("Anteile, größte zuerst, Rest zusammengefasst", () => {
    const r = shares({ google: 30, direkt: 50, instagram: 20, "beispiel.de": 0 }, sourceName, 2);
    expect(r.total).toBe(100);
    expect(r.rows).toEqual([
      { key: "direkt", label: "Direkt oder unbekannt", value: 50, share: 0.5 },
      { key: "google", label: "Google", value: 30, share: 0.3 },
    ]);
    expect(r.rest).toBe(20);
    expect(shares(undefined, sourceName)).toEqual({ rows: [], rest: 0, total: 0 });
  });

  it("Seiten mit Aufrufen und Einstiegen, verständlich benannt", () => {
    const rows = pageRows({ view: { "/": 50, "/termin/": 20, "/neu/": 1 }, entry: { "/": 30, "/termin/": 5 } });
    expect(rows).toEqual([
      { path: "/", label: "Startseite", views: 50, entries: 30 },
      { path: "/termin/", label: "Termin", views: 20, entries: 5 },
      { path: "/neu/", label: "/neu/", views: 1, entries: 0 },
    ]);
  });

  it("Kampagnen: Besuche und Anfragen über denselben Link, Quote nur mit Besuchen", () => {
    const rows = campaignRows({
      campaign: { "facebook|stufe-3-termin": 80, "instagram|bio": 40, "ohne-quelle|folge-01": 5 },
      lead_campaign: { "facebook|stufe-3-termin": 4, "instagram|ohne-kampagne": 1 },
    });
    expect(rows).toEqual([
      { key: "facebook|stufe-3-termin", source: "Facebook", campaign: "stufe-3-termin", visits: 80, leads: 4, quote: 0.05 },
      { key: "instagram|ohne-kampagne", source: "Instagram", campaign: "–", visits: 0, leads: 1, quote: null },
      { key: "instagram|bio", source: "Instagram", campaign: "bio", visits: 40, leads: 0, quote: 0 },
      { key: "ohne-quelle|folge-01", source: "–", campaign: "folge-01", visits: 5, leads: 0, quote: 0 },
    ]);
  });

  it("Klicks und Ländernamen", () => {
    expect(clickRows({ event: { "kontakt:whatsapp": 3 } }).map((r) => r.value)).toEqual([3, 0, 0]);
    expect(countryName("DE")).toBe("Deutschland");
    expect(countryName("AT")).toBe("Österreich");
  });
});

describe("Kalender", () => {
  it("Stufen im Verhältnis zum stärksten Tag", () => {
    expect([0, 1, 25, 26, 50, 75, 100].map((v) => level(v, 100))).toEqual([0, 1, 1, 2, 2, 3, 4]);
    expect(level(5, 0)).toBe(0);
  });

  it("Monatsraster ab Montag, Zukunft und Tage vor dem ersten Zählen ohne Wert", () => {
    // 1. Dezember 2026 ist ein Dienstag.
    const cells = monthGrid(2026, 11, { "2026-12-03": d(9, 4) }, TODAY, "2026-12-02");
    expect(cells[0]).toBeNull();
    expect(cells[1]).toMatchObject({ date: "2026-12-01", day: 1, stat: null, future: false });
    expect(cells[2]?.stat).toEqual(d(0, 0));
    expect(cells[3]?.stat).toEqual(d(9, 4));
    expect(cells[6]).toMatchObject({ date: TODAY, future: false });
    expect(cells[7]).toMatchObject({ date: "2026-12-07", future: true, stat: null });
    expect(cells).toHaveLength(1 + 31);
  });

  it("Jahresübersicht: Monatssummen, laufender und erster Monat als angebrochen", () => {
    const days = { "2026-03-10": d(10, 5, 1), "2026-03-11": d(4, 2), "2026-12-01": d(3, 1) };
    const months = yearMonths(2026, days, TODAY, "2026-03-10");
    expect(months[1].stat).toBeNull();
    expect(months[2]).toMatchObject({ name: "März", stat: d(14, 7, 1), partial: true });
    expect(months[3]).toMatchObject({ stat: d(0, 0), partial: false });
    expect(months[11]).toMatchObject({ short: "Dez", stat: d(3, 1), partial: true });
    expect(yearMonths(2027, days, TODAY, "2026-03-10").every((m) => m.stat === null)).toBe(true);
  });

  it("Jahresübersicht: gezählte Tage je Monat und Schnitt je Tag", () => {
    const months = yearMonths(2026, {}, TODAY, "2026-03-10");
    expect(months.map((m) => m.counted)).toEqual([0, 0, 22, 30, 31, 30, 31, 31, 30, 31, 30, 6]);
    // angebrochene Monate werden über den Schnitt vergleichbar
    expect(perDay(12, 6)).toBe(2);
    expect(perDay(5, 0)).toBeNull();
  });

  it("Monatsübersicht: Summe, gezählte Tage, Schnitt und stärkster Tag", () => {
    const cells = monthGrid(2026, 11, { "2026-12-02": d(5, 2), "2026-12-03": d(9, 4, 1), "2026-12-05": d(9, 4) }, TODAY, "2026-12-02");
    expect(monthSummary(cells, "e")).toEqual({ sum: 10, counted: 5, avg: 2, best: { date: "2026-12-03", value: 4 } });
    expect(monthSummary(cells, "l")).toEqual({ sum: 1, counted: 5, avg: 0.2, best: { date: "2026-12-03", value: 1 } });
    // vor dem ersten Zählen: nichts gezählt, kein Schnitt statt einer erfundenen Null
    expect(monthSummary(monthGrid(2026, 10, {}, TODAY, "2026-12-02"), "e")).toEqual({ sum: 0, counted: 0, avg: null, best: null });
    expect(monthSummary(monthGrid(2026, 11, {}, TODAY, "2026-12-02"), "e").best).toBeNull();
  });

  it("nutzt nur Tage, keine Uhrzeiten (Sommerzeit egal)", () => {
    const cells = monthGrid(2026, 2, {}, "2026-03-31", "2026-01-01");
    expect(cells.filter(Boolean).map((c) => c!.date)).toEqual(range("2026-03-01", "2026-03-31"));
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
  });
});
