import { describe, expect, it } from "vitest";
import { awards, level, milestones, weeklyChallenge } from "./achievements";
import { briefing, daysCsv, report, toCsv } from "./briefing";
import { normalizeContact } from "./contacts";
import type { ClosingSetup } from "./closing";
import { addDays, range } from "./dates";
import type { Days, Ledger } from "./performance";
import { initialVersions, type Task } from "./tasks";

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, name: id, kind: "check", target: 1, category: "business", area: "input", weight: 1, archived: false, ...over,
});
const versions = initialVersions([
  task("online", { name: "Online-Akquise", kind: "count", target: 10, weight: 2 }),
  task("calls", { name: "Calls", kind: "count", target: 4, weight: 2 }),
  task("sport", { name: "Sport", area: "personal", category: "gesundheit" }),
]);
const L = (days: Days, closing?: ClosingSetup): Ledger => ({ versions, days, closing });
const TODAY = "2026-12-06";

describe("Tagesbriefing", () => {
  it("setzt die größte Lücke im Tagesziel nach vorn", () => {
    const b = briefing(L({ [TODAY]: { counts: { online: 2 } } }), {}, TODAY);
    expect(b.priorities[0]).toMatchObject({ title: "8 × Online-Akquise", why: "bis zum Tagesziel von 10", href: "/cockpit/tag" });
    expect(b.priorities.map((p) => p.id)).toEqual(["task-online", "personal"]);
    expect(b.priorities[1]).toMatchObject({ title: "1 persönliche Aufgabe", why: "Sport" });
    expect(b.openTasks.map((t) => t.name)).toEqual(["Online-Akquise", "Calls", "Sport"]);
    expect(b.recommendations).toContain("Setze Monatsziele, dann rechnet das Cockpit Prognose und nötiges Tempo für dich.");
  });

  it("zeigt an Ruhetagen keine offenen Aufgaben", () => {
    const b = briefing(L({ [TODAY]: { counts: {}, rest: true } }), {}, TODAY);
    expect(b.openTasks).toEqual([]);
    expect(b.perfToday).toBeNull();
  });
});

describe("Berichte", () => {
  it("vergleicht mit dem Vorzeitraum und nennt Stärken und Schwächen mit Zahlen", () => {
    const days: Days = {};
    for (const d of range("2026-11-23", "2026-11-29")) days[d] = { counts: { online: 4, calls: 4, sport: 0 } };
    for (const d of range("2026-11-30", TODAY)) days[d] = { counts: { online: 10, calls: 4, sport: 0 }, appointments: { online: 1 } };
    const r = report(L(days), {}, "week", "2026-11-30", TODAY);
    expect(r.title).toBe("Wochenbericht KW 49");
    const online = r.lines.find((l) => l.label === "Online")!;
    expect(online).toMatchObject({ cur: "70", prev: "28" });
    expect(r.strengths.some((s) => s.startsWith("Online: 70 statt 28"))).toBe(true);
    expect(r.weaknesses.some((s) => s.startsWith("Gesundheit: nur 0 %"))).toBe(true);
    expect(r.potential[0]).toMatch(/Terminierungsquote von 7 %/);
    // Rechenwerte mit einer Stelle: 20 × 7/98 = 1,43, nicht gerundet auf „1“.
    expect(r.potential[0]).toContain("bringen 20 Kontaktversuche mehr rechnerisch 1,4 zusätzliche Termine.");
    expect(r.potential[1]).toBe("Stärkster Kanal der letzten 90 Tage: Online mit 7,1 Terminen je 100 Versuche.");
  });

  it("prüft Monatsziele erst am Monatsende als verfehlt", () => {
    const goals = { "2026-12": { appointments: 30, clients: 0, partners: 0, revenue: 0 } };
    const r = report(L({ [TODAY]: { counts: {}, appointments: { online: 2 } } }), goals, "month", TODAY, TODAY);
    expect(r.weaknesses.join(" ")).not.toContain("verfehlt");
    const done = report(L({ "2026-11-10": { counts: {}, appointments: { online: 2 } } }), { "2026-11": goals["2026-12"] }, "month", "2026-11-01", TODAY);
    expect(done.weaknesses).toContain("Ziel Termine verfehlt: 2 von 30.");
  });

  it("zeigt Rückmeldungen nur, wenn welche gezählt sind, und deine Begriffe für Abschlüsse", () => {
    const closing: ClosingSetup = { names: { clients: "Kunden" }, extra: [{ id: "xpolicen0001", name: "Policen" }], removed: [] };
    const days: Days = {
      "2026-11-30": { counts: { online: 10 }, responses: 4, clients: 1, extra: { xpolicen0001: 2 } },
      "2026-11-24": { counts: { online: 10 }, responses: 2, extra: { xpolicen0001: 1 } },
    };
    const r = report(L(days, closing), {}, "week", "2026-11-30", TODAY);
    const by = Object.fromEntries(r.lines.map((l) => [l.label, l]));
    expect(by["Rückmeldungen"]).toMatchObject({ cur: "4", prev: "2" });
    expect(by["Kunden"]).toMatchObject({ cur: "1", prev: "0" });
    expect(by["Policen"]).toMatchObject({ cur: "2", prev: "1" });
    expect(by["Mandanten"]).toBeUndefined();
    const plain = report(L({ "2026-11-30": { counts: { online: 10 } } }), {}, "week", "2026-11-30", TODAY);
    expect(plain.lines.map((l) => l.label)).not.toContain("Rückmeldungen");
    expect(plain.lines.map((l) => l.label)).toContain("Mandanten");
  });

  it("schreibt CSV, das Excel richtig liest und nichts ausführt", () => {
    const csv = toCsv([["Name", "Wert"], ["=SUMME(A1)", 5], ['Er sagt "ja"; gut', 1]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("'=SUMME(A1);5");
    expect(csv).toContain('"Er sagt ""ja""; gut";1');
    // Tagesleistung: Online halb (Gewicht 2), Calls und Sport offen: 1 / 5 = 20 %
    const rows = daysCsv(L({ [TODAY]: { counts: { online: 5 }, revenue: 900 } }), [TODAY]);
    expect(rows[0]).toEqual(["Datum", "Tagesleistung %", "Online", "Offline", "TTV", "Calls", "Rückmeldungen", "Termine", "Mandanten", "Vertriebspartner", "Umsatz €", "Ruhetag"]);
    expect(rows[1]).toEqual([TODAY, 20, 5, 0, 0, 0, 0, 0, 0, 0, 900, ""]);
  });

  it("CSV der Tage mit eigenen Feldern unter deinen Namen", () => {
    const closing: ClosingSetup = { names: { partners: "Partner" }, extra: [{ id: "xpolicen0001", name: "Policen" }], removed: [] };
    const rows = daysCsv(L({ [TODAY]: { counts: {}, responses: 3, extra: { xpolicen0001: 2 }, rest: true } }, closing), [TODAY]);
    expect(rows[0].slice(6)).toEqual(["Rückmeldungen", "Termine", "Mandanten", "Partner", "Policen", "Umsatz €", "Ruhetag"]);
    expect(rows[1]).toEqual([TODAY, "", 0, 0, 0, 0, 3, 0, 0, 0, 2, 0, "ja"]);
  });
});

describe("Erfolge", () => {
  it("vergibt Stufen nach Erfüllung, nicht nach Klicks", () => {
    const days: Days = {};
    for (const d of range(addDays(TODAY, -59), TODAY)) days[d] = { counts: { online: 10, calls: 4, sport: 1 } };
    const lv = level(L(days), TODAY);
    expect(lv.points).toBe(60);
    expect(lv.name).toBe("Im Rhythmus");
    expect(lv.next?.name).toBe("Etabliert");
    const ms = milestones(L(days), [], TODAY);
    expect(ms.find((m) => m.id === "streak30")?.done).toBe(true);
    expect(ms.map((m) => m.id)).not.toContain("npl100");
    expect(ms.find((m) => m.id === "won1")?.done).toBe(false);
    // Gewonnene Kontakte der früheren Namensliste zählen weiter, damit Erreichtes erreicht bleibt.
    const won = milestones(L(days), [normalizeContact({ name: "Mara Beispiel", status: "gewonnen" })], TODAY);
    expect(won.find((m) => m.id === "won1")).toMatchObject({ done: true, detail: "1 von 1 Abschlüssen" });
    expect(awards(L(days), TODAY).map((a) => a.id)).toEqual(["perfect-week", "streak14"]);
  });

  it("baut die Wochen-Challenge aus dem schwächsten Kanal", () => {
    const days: Days = {};
    for (const d of range("2026-11-23", "2026-11-29")) days[d] = { counts: { online: 10, calls: 1 } };
    days[TODAY] = { counts: { calls: 3 } };
    const c = weeklyChallenge(L(days), TODAY)!;
    expect(c.channel).toBe("calls");
    expect(c.target).toBe(11); // 7 Versuche Vorwoche: max(ceil(8,4)=9, min(28, ceil(10,5)=11)) = 11
    expect(c.done).toBe(3);
  });
});
