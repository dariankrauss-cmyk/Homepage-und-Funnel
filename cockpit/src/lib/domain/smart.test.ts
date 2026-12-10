import { describe, expect, it } from "vitest";
import { baseWindow } from "./chain";
import { normalizeContact, type Contact } from "./contacts";
import { addDays, range, type DateStr } from "./dates";
import type { Days, Ledger } from "./performance";
import { spanDates } from "./periods";
import { positiveTrends, smart, type SmartInsight } from "./smart";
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
const WEEK = spanDates("week", TODAY);

/** Sätze zählen; ein Punkt nach einer Ziffer (6. Dez, 1.500) beendet keinen Satz. */
const sentences = (t: string) => t.split(/(?<=[a-zA-ZäöüÄÖÜß%€)][.!?])\s+/).filter(Boolean).length;

function rich(): Days {
  const out: Days = {};
  baseWindow(WEEK).forEach((d, i) => {
    out[d] = { counts: { online: 10, sport: 1 }, appointments: { online: 1 }, ...(i % 4 === 0 ? { clients: 1, revenue: 2000 } : {}) };
  });
  WEEK.slice(0, 6).forEach((d) => (out[d] = { counts: { online: 10, calls: 4, sport: 1 } }));
  out[WEEK[0]].appointments = { online: 2 };
  out[WEEK[2]].appointments = { calls: 1 };
  out[WEEK[2]].clients = 1;
  out[WEEK[2]].revenue = 1500;
  return out;
}

const overdue = (id: string): Contact => normalizeContact({ id, name: id, status: "followup", maxStage: 2, followUp: "2026-12-01" });

function expectWellFormed(list: SmartInsight[]) {
  for (const i of list) {
    expect(i.title.length, i.id).toBeGreaterThan(0);
    expect(sentences(i.text), `${i.id}: ${i.text}`).toBeLessThanOrEqual(2);
    expect(["beleg", "vermutung"]).toContain(i.evidence);
    expect(i.basis.length, i.id).toBeGreaterThan(0);
  }
}

describe("Erkenntnisse", () => {
  it("erfinden ohne Daten nichts", () => {
    const s = smart(L({}), [], {}, TODAY, WEEK);
    expect(s.potential).toBeNull();
    expect(s.insights).toEqual([]);
    expect(s.actions.length).toBeLessThanOrEqual(3);
    expectWellFormed(s.actions);
  });

  it("nennen das größte Potenzial mit Zahlen und kennzeichnen den Euro-Betrag als Vermutung", () => {
    const s = smart(L(rich()), [], {}, TODAY, WEEK);
    expect(s.potential?.id).toBe("potential-appointments");
    expect(s.potential?.title).toBe("Terminquote unter deinem Schnitt");
    expect(s.potential?.text).toMatch(/^3,6 % statt üblich 10 %: 5,4 Termine weniger\. Das entspricht rund 2\.760 € Umsatz\.$/);
    expect(s.potential?.evidence).toBe("vermutung");
    expect(s.potential?.basis).toMatch(/3 aus 84 Kontaktversuchen/);
    expect(s.insights[0]).toBe(s.potential);
    expectWellFormed(s.insights);
  });

  it("melden ein Ziel hinter Plan mit Hochrechnung und nötigem Tempo", () => {
    const s = smart(L(rich()), [], { "2026-12": { appointments: 40, clients: 0, partners: 0, revenue: 0 } }, TODAY, WEEK);
    const g = s.insights.find((i) => i.kind === "goal")!;
    expect(g.title).toBe("Termine hinter Plan");
    // Im Dezember (1.–6.) 1 Termin: hochgerechnet 1 ÷ 6 × 31 = 5,2 → 5; nötig (40 − 1) ÷ 25 Tage = 1,56 → 1,6
    expect(g.text).toBe("Termine: Hochrechnung 5 von 40. Nötig sind 1,6 pro Tag, bisher 0,2.");
    expect(g.evidence).toBe("vermutung");
    const ok = smart(L(rich()), [], { "2026-12": { appointments: 2, clients: 0, partners: 0, revenue: 0 } }, TODAY, WEEK);
    expect(ok.insights.find((i) => i.kind === "goal")?.title).toBe("Monatsziele auf Kurs");
  });

  it("weichen ohne Lücke in der Kette auf überfällige Wiedervorlagen aus (Beleg)", () => {
    const s = smart(L({}), [overdue("a"), overdue("b")], {}, TODAY, WEEK);
    expect(s.potential?.title).toBe("Warme Kontakte warten");
    expect(s.potential?.text).toBe("2 Wiedervorlagen sind überfällig. Diese Kontakte kennen dich schon.");
    expect(s.potential?.evidence).toBe("beleg");
  });

  it("nennen den Engpass der Namensliste nicht doppelt, wenn er schon das Potenzial ist", () => {
    // 10 Gespräche, 1 Termin: Engpass Gespräche → Termine
    const contacts = Array.from({ length: 10 }, (_, i) => normalizeContact({ id: `k${i}`, name: `K${i}`, status: i ? "gespraech" : "termin", maxStage: i ? 2 : 3 }));
    const withLeak = smart(L(rich()), contacts, {}, TODAY, WEEK);
    expect(withLeak.chain.leak).toBe("appointments");
    expect(withLeak.insights.some((i) => i.kind === "bottleneck")).toBe(false);
    const noLeak = smart(L({}), contacts, {}, TODAY, WEEK);
    const b = noLeak.insights.find((i) => i.kind === "bottleneck")!;
    expect(b.title).toBe("Engpass: Gespräche → Termine");
    expect(b.text).toBe("Nur 10 % kommen weiter (1 von 10). Hier verlierst du anteilig die meisten Kontakte.");
  });

  it("erkennen Stärken, Schwächen und Zuwachs aus belastbaren Mengen", () => {
    const days: Days = {};
    for (const d of range(addDays(TODAY, -27), addDays(TODAY, -14))) days[d] = { counts: { online: 2, calls: 1, sport: 0 } };
    for (const d of range(addDays(TODAY, -13), TODAY)) days[d] = { counts: { online: 6, calls: 4, sport: 0 }, appointments: { calls: 1 } };
    const up = positiveTrends(L(days), TODAY);
    // Calls wachsen um 300 %, Online um 200 %
    expect(up.map((u) => u.id)).toEqual(["act-calls", "act-online", "appts"].filter((id) => up.some((u) => u.id === id)));
    expect(up[0].id).toBe("act-calls");
    const s = smart(L(days), [], {}, TODAY, WEEK);
    expect(s.insights.some((i) => i.id === "weakness-gesundheit")).toBe(true);
    expect(s.insights.find((i) => i.kind === "strength")?.title).toBe("Stärkster Kanal: Calls");
    expect(s.insights.find((i) => i.tone === "good" && i.kind === "trend")?.title).toMatch(/^Zuwachs um/);
    expectWellFormed(s.insights);
  });

  it("geben höchstens drei nächste Schritte, das konkrete Tempo statt „Tempo erhöhen“", () => {
    const goals = { "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 30000 } };
    const s = smart(L(rich()), [overdue("a")], goals, TODAY, WEEK);
    expect(s.actions.length).toBeLessThanOrEqual(3);
    expect(s.actions[0].id).toBe("action-overdue");
    const tempo = s.actions.find((a) => a.id === "action-tempo");
    expect(tempo?.title).toMatch(/^\d+ Kontaktversuche pro Arbeitstag$/);
    expect(tempo?.evidence).toBe("vermutung");
    expect(s.actions.some((a) => a.id.startsWith("action-goal-"))).toBe(false);
    expectWellFormed(s.actions);
  });

  it("lassen weg, was der Filter nicht erlaubt, und füllen die Schritte trotzdem auf", () => {
    const goals = { "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 30000 } };
    const allow = (i: { id: string; kind: string }) => i.kind !== "potential" && i.id !== "action-tempo";
    const s = smart(L(rich()), [overdue("a")], goals, TODAY, WEEK, allow);
    expect(s.potential).toBeNull();
    expect(s.insights.some((i) => i.kind === "potential")).toBe(false);
    expect(s.actions.some((a) => a.id === "action-tempo")).toBe(false);
    // Ohne konkretes Tempo kommt der allgemeine Ziel-Hinweis des Briefings zurück.
    expect(s.actions.some((a) => a.id.startsWith("action-goal-"))).toBe(true);
    const none = smart(L(rich()), [overdue("a")], goals, TODAY, WEEK, () => false);
    expect([none.potential, none.insights.length, none.actions.length]).toEqual([null, 0, 0]);
    // Die Kette selbst bleibt, sie ist keine Erkenntnis.
    expect(none.chain.steps).toHaveLength(5);
  });
});

describe("Sätze zählen", () => {
  it("trennt nicht an Datumsangaben und Tausenderpunkten", () => {
    expect(sentences("Bis 6. Dez sind es 1.500 €. Das reicht.")).toBe(2);
  });
});

void (null as unknown as DateStr);
