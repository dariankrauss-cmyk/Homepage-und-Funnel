import { describe, expect, it } from "vitest";
import { baseWindow } from "./chain";
import type { Days, Ledger } from "./performance";
import { insights } from "./insights";
import { gapIn, kurs, stand, withHints } from "./lage";
import { spanDates } from "./periods";
import type { SmartInsight } from "./smart";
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
const TODAY = "2026-12-06"; // Sonntag
const WEEK = spanDates("week", TODAY); // 30.11. bis 6.12.

/** 90 Tage davor: online voll, Calls nie, Sport immer (60 %); diese Woche bis gestern alles erfüllt, heute nichts. */
function rich(): Days {
  const out: Days = {};
  baseWindow(WEEK).forEach((d) => (out[d] = { counts: { online: 10, sport: 1 } }));
  WEEK.slice(0, 6).forEach((d) => (out[d] = { counts: { online: 10, calls: 4, sport: 1 } }));
  out[WEEK[0]].appointments = { online: 2 };
  out[WEEK[2]].appointments = { calls: 1 };
  out[WEEK[2]].clients = 1;
  out[WEEK[2]].revenue = 1500;
  return out;
}

describe("Lagebild: Stand", () => {
  it("zeigt heute, Woche, Monat und Serie aus denselben Regeln wie die Tagesleistung", () => {
    const s = stand(L(rich()), TODAY);
    expect(s.today).toBe(0);
    expect([s.done, s.total, s.rest]).toEqual([0, 3, false]);
    expect(s.week).toBeCloseTo(6 / 7, 6);
    expect(s.month).toBeCloseTo(5 / 6, 6);
    // November: 29 Tage zu 60 %, der 30. voll
    expect(s.monthPrev).toBeCloseTo((29 * 0.6 + 1) / 30, 6);
    expect(s.streak).toBe(6);
    expect(s.started).toBe(true);
  });

  it("unterscheidet „noch nichts eingetragen“ von 0 %", () => {
    const s = stand(L({}), TODAY);
    expect(s.started).toBe(false);
    expect(s.weekPrev).toBeNull();
    expect(s.monthPrev).toBeNull();
  });

  it("zählt einen Ruhetag nicht", () => {
    const days = rich();
    days[TODAY] = { counts: {}, rest: true };
    const s = stand(L(days), TODAY);
    expect(s.rest).toBe(true);
    expect(s.today).toBeNull();
    expect(s.week).toBe(1);
  });
});

describe("Lagebild: Kurs", () => {
  it("vergleicht jedes Monatsziel mit dem anteiligen Soll bis heute", () => {
    const k = kurs(L(rich()), { "2026-12": { appointments: 40, clients: 2, partners: 0, revenue: 1000 } }, TODAY);
    expect(k.day).toBe(6);
    expect(k.days).toBe(31);
    expect(k.elapsed).toBeCloseTo(6 / 31, 6);
    expect(k.rows.map((r) => [r.key, r.actual, r.status])).toEqual([
      ["appointments", 1, "hinter Plan"], // Soll bis heute 40 × 6 ÷ 31 = 7,7
      ["clients", 1, "im Plan"], // Soll bis heute 0,39
      ["revenue", 1500, "erreicht"],
    ]);
    expect(k.rows[0].due).toBeCloseTo(240 / 31, 6);
  });

  it("nennt die Abschlussfelder mit deinen Begriffen", () => {
    const own: Ledger = { ...L(rich()), closing: { names: { clients: "Kunden", partners: "Partner" }, extra: [], removed: [] } };
    const k = kurs(own, { "2026-12": { appointments: 40, clients: 2, partners: 1, revenue: 0 } }, TODAY);
    expect(k.rows.map((r) => r.label)).toEqual(["Termine", "Kunden", "Partner"]);
  });

  it("hat ohne Monatsziel keine Zeilen", () => {
    expect(kurs(L(rich()), {}, TODAY).rows).toEqual([]);
    expect(kurs(L(rich()), { "2026-11": { appointments: 5, clients: 0, partners: 0, revenue: 0 } }, TODAY).rows).toEqual([]);
  });
});

describe("Lagebild: größter Rückstand", () => {
  it("nimmt den kleinsten Anteil am Soll, bei Gleichstand die größere Menge", () => {
    // Alle drei Aufgaben stehen bei 6 von 7 Tagen; online fehlen 10, Calls 4, Sport 1.
    const r = gapIn(L(rich()), WEEK, TODAY);
    expect(r.tracked).toBe(3);
    expect(r.gap).toEqual({ id: "online", name: "online", actual: 60, target: 70, missing: 10 });
    const days = rich();
    days[TODAY] = { counts: { online: 10, calls: 1, sport: 1 } };
    expect(gapIn(L(days), WEEK, TODAY).gap).toMatchObject({ id: "calls", actual: 25, target: 28, missing: 3 });
  });

  it("meldet nichts, wenn alles im Soll ist", () => {
    const days = rich();
    days[TODAY] = { counts: { online: 10, calls: 4, sport: 1 } };
    expect(gapIn(L(days), WEEK, TODAY)).toEqual({ gap: null, tracked: 3 });
  });
});

describe("Erkenntnisse mit einfachen Hinweisen", () => {
  const ins = (id: string): SmartInsight => ({ id, kind: "strength", tone: "good", title: "t", text: "x.", evidence: "beleg", basis: "b", weight: 0 });

  it("übernimmt nur Beobachtungen, keine Aufgaben, und lässt doppelte Themen weg", () => {
    const hints = [
      { kind: "ok" as const, type: "fact" as const, topic: "channel" as const, href: "/a", text: "Kanal." },
      { kind: "ok" as const, type: "fact" as const, topic: "streak" as const, href: "/b", text: "Serie." },
      { kind: "todo" as const, type: "action" as const, topic: "task" as const, href: "/c", text: "Tun." },
    ];
    expect(withHints([], hints).map((i) => i.title)).toEqual(["Bester Kanal", "Erfolgsserie"]);
    const merged = withHints([ins("strength-channel-online")], hints);
    expect(merged.map((i) => i.id)).toEqual(["strength-channel-online", "hint-streak-0"]);
    expect(merged[1]).toMatchObject({ kind: "hint", evidence: "beleg", href: "/b", text: "Serie." });
  });

  it("kennzeichnet die alten Hinweise als Aufgabe oder Beobachtung mit Ziel", () => {
    const list = insights(L(rich()), TODAY);
    expect(list.find((h) => h.topic === "streak")).toMatchObject({ type: "fact", text: "Du hast 6 Tage in Folge deine Ziele erreicht." });
    for (const h of list) {
      expect(h.href).toMatch(/^\/cockpit\//);
      expect(h.href).not.toContain("/npl");
    }
  });
});
