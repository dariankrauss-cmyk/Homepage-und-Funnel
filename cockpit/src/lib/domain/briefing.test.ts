import { describe, expect, it } from "vitest";
import { awards, level, milestones, weeklyChallenge } from "./achievements";
import { briefing, daysCsv, report, toCsv } from "./briefing";
import { normalizeContact } from "./contacts";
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
const L = (days: Days): Ledger => ({ versions, days });
const TODAY = "2026-12-06";

describe("Tagesbriefing", () => {
  it("setzt überfällige Wiedervorlagen und die größte Lücke nach vorn", () => {
    const contacts = [
      normalizeContact({ id: "a", name: "Anna Alt", followUp: "2026-12-01", status: "followup", priority: "hoch", potential: "mandant" }),
      normalizeContact({ id: "b", name: "Ben Bald", followUp: TODAY, status: "kontaktiert" }),
    ];
    const b = briefing(L({ [TODAY]: { counts: { online: 2 } } }), contacts, {}, TODAY);
    expect(b.priorities).toHaveLength(3);
    expect(b.priorities[0].title).toBe("1 überfällige Wiedervorlage erledigen");
    expect(b.priorities[0].why).toBe("Anna Alt");
    expect(b.priorities[1].title).toBe("8 × Online-Akquise");
    expect(b.openTasks.map((t) => t.name)).toEqual(["Online-Akquise", "Calls", "Sport"]);
    expect(b.followUps.map((c) => c.name)).toEqual(["Anna Alt", "Ben Bald"]);
    expect(b.recommendations).toContain("Setze Monatsziele, dann rechnet das Cockpit Prognose und nötiges Tempo für dich.");
  });

  it("zeigt an Ruhetagen keine offenen Aufgaben", () => {
    const b = briefing(L({ [TODAY]: { counts: {}, rest: true } }), [], {}, TODAY);
    expect(b.openTasks).toEqual([]);
    expect(b.perfToday).toBeNull();
  });
});

describe("Berichte", () => {
  it("vergleicht mit dem Vorzeitraum und nennt Stärken und Schwächen mit Zahlen", () => {
    const days: Days = {};
    for (const d of range("2026-11-23", "2026-11-29")) days[d] = { counts: { online: 4, calls: 4, sport: 0 } };
    for (const d of range("2026-11-30", TODAY)) days[d] = { counts: { online: 10, calls: 4, sport: 0 }, appointments: { online: 1 } };
    const r = report(L(days), [], {}, "week", "2026-11-30", TODAY);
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
    const r = report(L({ [TODAY]: { counts: {}, appointments: { online: 2 } } }), [], goals, "month", TODAY, TODAY);
    expect(r.weaknesses.join(" ")).not.toContain("verfehlt");
    const done = report(L({ "2026-11-10": { counts: {}, appointments: { online: 2 } } }), [], { "2026-11": goals["2026-12"] }, "month", "2026-11-01", TODAY);
    expect(done.weaknesses).toContain("Ziel Termine verfehlt: 2 von 30.");
  });

  it("schreibt CSV, das Excel richtig liest und nichts ausführt", () => {
    const csv = toCsv([["Name", "Wert"], ["=SUMME(A1)", 5], ['Er sagt "ja"; gut', 1]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("'=SUMME(A1);5");
    expect(csv).toContain('"Er sagt ""ja""; gut";1');
    // Tagesleistung: Online halb (Gewicht 2), Calls und Sport offen: 1 / 5 = 20 %
    const rows = daysCsv(L({ [TODAY]: { counts: { online: 5 }, revenue: 900 } }), [TODAY]);
    expect(rows[1]).toEqual([TODAY, 20, 5, 0, 0, 0, 0, 0, 0, 900, ""]);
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
    expect(ms.find((m) => m.id === "npl100")?.detail).toBe("0 von 100 Kontakten");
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
