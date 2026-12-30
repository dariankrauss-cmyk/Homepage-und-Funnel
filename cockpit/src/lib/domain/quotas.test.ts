import { describe, expect, it } from "vitest";
import { normalizeGoal, outputPerf, quotas } from "./quotas";

describe("Quoten aus dem Tagesprotokoll", () => {
  const D = ["2026-12-01", "2026-12-02"];

  it("ohne Aktivität keine Terminierungsquote, nie 0 %", () => {
    const q = quotas({}, D);
    expect(q.terminierung).toMatchObject({ v: null, a: 0, b: 0 });
    expect(q.abschluss.v).toBeNull();
  });

  it("Quoten nennen Zähler und Nenner", () => {
    const q = quotas({
      "2026-12-01": { counts: { online: 8, calls: 2 }, responses: 3, appointments: { online: 2 }, clients: 1 },
      "2026-12-02": { counts: { online: 0 }, responses: 1 },
      // außerhalb des Zeitraums
      "2026-12-03": { counts: { online: 50 }, responses: 9 },
    }, D);
    expect(q.terminierung).toMatchObject({ v: 0.2, a: 2, b: 10 });
    expect(q.rueckmeldung).toMatchObject({ v: 0.4, a: 4, b: 10 });
    expect(q.abschluss).toMatchObject({ v: 0.5, a: 1, b: 2 });
    expect(q.kanal.find((k) => k.id === "online")).toMatchObject({ activity: 8, appointments: 2, q: 0.25 });
    expect(q.kanal.find((k) => k.id === "offline")?.q).toBeNull();
  });

  it("ohne gezählte Rückmeldung „–“ statt 0 %", () => {
    const q = quotas({ "2026-12-01": { counts: { online: 8 } } }, D);
    expect(q.rueckmeldung).toMatchObject({ v: null, a: 0, b: 8 });
  });

  it("mehr Abschlüsse als Termine zählen als 100 %", () => {
    const q = quotas({ "2026-12-01": { counts: {}, appointments: { calls: 1 }, clients: 3 } }, D);
    expect(q.abschluss).toMatchObject({ v: 1, a: 3, b: 1 });
  });
});

describe("Output-Erfüllung", () => {
  it("über gesetzte Ziele, ohne Ziel kein Wert", () => {
    const days = { "2026-12-01": { counts: {}, appointments: { online: 3 }, revenue: 5000 } };
    expect(outputPerf(days, ["2026-12-01"], undefined)).toBeNull();
    expect(outputPerf(days, ["2026-12-01"], { appointments: 6, clients: 0, partners: 0, revenue: 2500 })).toBe(0.75);
  });
  it("Ziele aus alten Sicherungen werden gelesen, Unsinn wird 0", () => {
    expect(normalizeGoal({ appointments: "12", clients: -3, revenue: 1000.4 })).toMatchObject({ appointments: 12, clients: 0, revenue: 1000.4 });
  });
});
