import { describe, expect, it } from "vitest";
import { activityTarget, baseWindow, chain, monthNeed, workdaysLeft } from "./chain";
import { addDays } from "./dates";
import type { Days, Ledger } from "./performance";
import { spanDates } from "./periods";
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
const TODAY = "2026-12-06"; // Sonntag
const WEEK = spanDates("week", TODAY); // 30. Nov – 6. Dez

/** 90 Tage vor der Woche: 10 Versuche und 1 Termin je Tag, jeder vierte Tag ein Abschluss über 2.000 €. */
function baseDays(): Days {
  const out: Days = {};
  baseWindow(WEEK).forEach((d, i) => {
    out[d] = { counts: { online: 10 }, appointments: { online: 1 }, ...(i % 4 === 0 ? { clients: 1, revenue: 2000 } : {}) };
  });
  return out;
}

/** Diese Woche: Mo–Sa je 10 Online und 4 Calls, 3 Termine, 1 Abschluss über 1.500 €. */
function weekDays(): Days {
  const out: Days = {};
  WEEK.slice(0, 6).forEach((d) => (out[d] = { counts: { online: 10, calls: 4 } }));
  out[WEEK[0]].appointments = { online: 2 };
  out[WEEK[2]].appointments = { calls: 1 };
  out[WEEK[2]].clients = 1;
  out[WEEK[2]].revenue = 1500;
  return out;
}

/** Rückmeldungen in die Tage schreiben, ohne die übrigen Werte zu verlieren. */
function withResponses(days: Days, perDay: Record<string, number>): Days {
  const out: Days = { ...days };
  for (const [d, n] of Object.entries(perDay)) out[d] = { ...(out[d] ?? { counts: {} }), responses: n };
  return out;
}

describe("Leistungskette", () => {
  it("sagt ohne Daten „nicht erfasst“ statt 0 und nennt keinen Engpass", () => {
    const c = chain(L({}), WEEK, TODAY);
    expect(c.steps.map((s) => s.label)).toEqual(["Kontaktversuche", "Rückmeldungen", "Termine", "Abschlüsse", "Umsatz"]);
    expect(c.steps[1].value).toBeNull();
    expect(c.steps[1].rateBasis).toBe("nicht erfasst");
    expect(c.leak).toBeNull();
    expect(c.note).toMatch(/nicht erfasst/);
    for (const s of c.steps) expect(s.gapEur).toBeNull();
  });

  it("rechnet Lücken gegen die eigene Quote der 90 Tage davor und findet die größte in Euro", () => {
    const c = chain(L({ ...baseDays(), ...weekDays() }), WEEK, TODAY);
    const by = Object.fromEntries(c.steps.map((s) => [s.key, s]));
    // Vergleich: 900 Versuche, 90 Termine (10 %), 23 Abschlüsse (25,6 %), 46.000 € (2.000 € je Abschluss)
    const close = 23 / 90;
    expect(by.appointments.base).toBeCloseTo(0.1);
    expect(by.clients.base).toBeCloseTo(close);
    expect(by.revenue.base).toBe(2000);
    // Woche: 84 Versuche bei 98 Soll (7 Tage × 14), 3 Termine, 1 Abschluss, 1.500 €
    expect(c.activityTarget).toBe(98);
    expect(by.attempts.value).toBe(84);
    expect(by.attempts.gap).toBe(14);
    expect(by.attempts.gapEur).toBeCloseTo(14 * 0.1 * close * 2000);
    expect(by.appointments.rate).toBeCloseTo(3 / 84);
    expect(by.appointments.gap).toBeCloseTo(84 * 0.1 - 3);
    expect(by.appointments.gapEur).toBeCloseTo((84 * 0.1 - 3) * close * 2000);
    expect(by.clients.gap).toBe(0); // 3 × 25,6 % = 0,77 erwartet, 1 erreicht
    expect(by.revenue.gap).toBe(500);
    expect(c.leak).toBe("appointments");
    expect(by.appointments.rateLabel).toBe("Terminquote");
    expect(by.appointments.rateBasis).toBe("3 aus 84 Kontaktversuchen");
    expect(by.appointments.gapWhy).toMatch(/üblichen Terminquote \(10 %\) wären es 8,4 gewesen, erreicht sind 3/);
  });

  it("rechnet über Rückmeldungen, wenn sie in der Woche und davor zu den Terminen passen", () => {
    const base = baseWindow(WEEK);
    // 120 Rückmeldungen im Vergleichszeitraum (mehr als die 90 Termine), 6 in der Woche
    const perDay: Record<string, number> = {};
    base.forEach((d, i) => (perDay[d] = i < 30 ? 2 : 1));
    WEEK.slice(0, 6).forEach((d) => (perDay[d] = 1));
    const c = chain(L(withResponses({ ...baseDays(), ...weekDays() }, perDay)), WEEK, TODAY);
    expect(c.viaResponses).toBe(true);
    expect(c.note).toBeNull();
    const r = c.steps[1];
    expect(r.value).toBe(6);
    expect(r.base).toBeCloseTo(120 / 900);
    expect(r.rateBasis).toBe("6 aus 84 Kontaktversuchen");
    expect(r.gap).toBeCloseTo(84 * (120 / 900) - 6);
    const t = c.steps[2];
    expect(t.rateLabel).toBe("Terminquote je Rückmeldung");
    expect(t.rate).toBeCloseTo(3 / 6);
    expect(t.base).toBeCloseTo(90 / 120);
  });

  it("rechnet Termine direkt aus Versuchen, wenn weniger Rückmeldungen als Termine erfasst sind", () => {
    const c = chain(L(withResponses({ ...baseDays(), ...weekDays() }, { [WEEK[1]]: 1 })), WEEK, TODAY);
    expect(c.viaResponses).toBe(false);
    expect(c.note).toMatch(/weniger Rückmeldungen \(1\) als Termine \(3\)/);
    expect(c.steps[1].value).toBe(1);
    expect(c.steps[1].rate).toBeNull();
    expect(c.steps[2].rateLabel).toBe("Terminquote");
  });

  it("ohne genug Rückmeldungen davor: Wert zeigen, aber nicht über sie rechnen", () => {
    const c = chain(L(withResponses({ ...baseDays(), ...weekDays() }, { [WEEK[0]]: 3, [WEEK[1]]: 2 })), WEEK, TODAY);
    expect(c.steps[1].value).toBe(5);
    expect(c.viaResponses).toBe(false);
    expect(c.note).toMatch(/Vergleichszeitraum/);
  });

  it("zählt nur bis heute und das Soll nur an gezählten Tagen", () => {
    const days = weekDays();
    days[WEEK[3]] = { counts: {}, rest: true };
    expect(activityTarget(L(days), WEEK, TODAY)).toBe(6 * 14);
    const c = chain(L(days), [...WEEK, addDays(TODAY, 1)], TODAY);
    expect(c.steps[0].value).toBe(70);
  });
});

describe("Bedarf bis zum Monatsziel", () => {
  const g = { appointments: 0, clients: 0, partners: 0, revenue: 12000 };

  it("rechnet rückwärts mit den eigenen Quoten und nennt jeden Schritt", () => {
    const n = monthNeed(L({ ...baseDays(), ...weekDays() }), g, TODAY);
    // Quoten der letzten 90 Tage bis heute: Umsatz je Abschluss, Abschluss- und Terminquote
    expect(n.missing).toBeNull();
    expect(n.clients).toBeGreaterThan(0);
    expect(n.steps[0]).toMatch(/^Umsatz: noch 10\.500 € ÷ /);
    expect(n.steps.at(-1)).toMatch(/pro Arbeitstag$/);
    expect(n.workdays).toBe(workdaysLeft(L({}), TODAY));
    expect(n.attemptsPerDay).toBeCloseTo(n.attempts / n.workdays);
  });

  it("nimmt das strengere Ziel und schätzt ohne Daten nichts", () => {
    const strict = monthNeed(L({ ...baseDays(), ...weekDays() }), { ...g, revenue: 0, clients: 30 }, TODAY);
    expect(strict.clients).toBe(29);
    expect(strict.steps[0]).toBe("Ziel Mandanten: noch 29 Abschlüsse");
    const none = monthNeed(L({}), g, TODAY);
    expect(none.missing).toMatch(/Umsatz je Abschluss fehlen Daten/);
    expect(none.attemptsPerDay).toBeNull();
    expect(monthNeed(L({}), undefined, TODAY).missing).toMatch(/Kein Monatsziel/);
  });

  it("nennt das Ziel mit deinem Begriff fürs erste Abschlussfeld", () => {
    const own = L({ ...baseDays(), ...weekDays() }, { names: { clients: "Kunden" }, extra: [], removed: [] });
    expect(monthNeed(own, { ...g, revenue: 0, clients: 30 }, TODAY).steps[0]).toBe("Ziel Kunden: noch 29 Abschlüsse");
    expect(monthNeed(L({}, { names: { clients: "Kunden" }, extra: [], removed: [] }), undefined, TODAY).missing).toBe("Kein Monatsziel für Umsatz, Kunden oder Termine gesetzt.");
  });

  it("zählt verbleibende Arbeitstage ohne Wochenende und markierte Ruhetage", () => {
    // 6. Dez 2026 ist Sonntag: 7.–31. Dez hat 19 Werktage
    expect(workdaysLeft(L({}), TODAY)).toBe(19);
    expect(workdaysLeft(L({ "2026-12-24": { counts: {}, rest: true } }), TODAY)).toBe(18);
  });
});
