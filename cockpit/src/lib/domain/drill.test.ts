import { describe, expect, it } from "vitest";
import { range } from "./dates";
import { activityHeat, drill } from "./drill";
import type { Days, Ledger } from "./performance";
import { normalizeContact, type Contact } from "./contacts";
import { stageConversion } from "./quotas";
import { initialVersions, type Task } from "./tasks";

const TODAY = "2026-12-06";
const task = (id: string, target: number): Task => ({
  id, name: id, kind: "count", target, category: "business", area: "input", weight: 1, archived: false,
});

describe("Drill-down", () => {
  const days: Days = {
    "2026-12-01": { counts: { online: 3, calls: 2 }, appointments: { calls: 1 } },
    "2026-12-03": { counts: { offline: 4 }, clients: 1, revenue: 2500 },
    "2026-12-06": { counts: { online: 1 } },
    // Zukunft zählt nicht
    "2026-12-07": { counts: { online: 50 } },
  };

  it("teilt eine Woche in Tage und zeigt die Kanäle", () => {
    const week = range("2026-11-30", "2026-12-06");
    const d = drill(days, week, "activity", TODAY);
    expect(d.unit).toBe("day");
    expect(d.groups).toHaveLength(7);
    expect(d.total).toBe(10);
    expect(d.max).toBe(5);
    const first = d.groups.find((g) => g.key === "2026-12-01")!;
    expect(first.value).toBe(5);
    expect(first.days[0].parts).toEqual([{ label: "Online", value: 3 }, { label: "Calls", value: 2 }]);
  });

  it("teilt einen Monat in Kalenderwochen und lässt künftige Tage weg", () => {
    const month = range("2026-12-01", "2026-12-31");
    const d = drill(days, month, "activity", TODAY);
    expect(d.unit).toBe("week");
    expect(d.groups.map((g) => g.label)).toEqual(["KW 49 · ab 1. Dez"]);
    expect(d.groups[0].days.map((x) => x.date)).toEqual(range("2026-12-01", "2026-12-06"));
    expect(d.total).toBe(10);
  });

  it("teilt ein Jahr in Monate und rechnet Termine, Mandanten und Umsatz", () => {
    const year = range("2026-01-01", "2026-12-31");
    expect(drill(days, year, "appointments", TODAY)).toMatchObject({ unit: "month", total: 1 });
    expect(drill(days, year, "clients", TODAY).total).toBe(1);
    const rev = drill(days, year, "revenue", TODAY);
    expect(rev.groups).toHaveLength(12);
    expect(rev.groups[11]).toMatchObject({ label: "Dezember 2026", value: 2500 });
    expect(rev.groups[11].days.find((x) => x.date === "2026-12-03")!.parts).toEqual([]);
  });

  it("bleibt ohne Daten bei 0, ohne durch 0 zu teilen", () => {
    const d = drill({}, range("2026-12-01", "2026-12-06"), "revenue", TODAY);
    expect(d.total).toBe(0);
    expect(d.max).toBe(0);
  });
});

describe("Aktivitäts-Heatmap", () => {
  const L = (days: Days, tasks: Task[]): Ledger => ({ versions: initialVersions(tasks), days });

  it("misst Kontaktversuche am Tagesziel der Kanal-Aufgaben", () => {
    const tasks = [task("online", 10), task("calls", 10), task("sport", 1)];
    expect(activityHeat(L({ [TODAY]: { counts: { online: 10, calls: 10 } } }, tasks), TODAY)).toEqual({ value: 20, goal: 20, level: 5 });
    expect(activityHeat(L({ [TODAY]: { counts: { online: 5 } } }, tasks), TODAY).level).toBe(2);
    expect(activityHeat(L({}, tasks), TODAY)).toEqual({ value: 0, goal: 20, level: 0 });
  });

  it("zeigt ohne Kanal-Aufgaben nur, dass etwas los war", () => {
    expect(activityHeat(L({ [TODAY]: { counts: { online: 2 } } }, [task("sport", 1)]), TODAY)).toEqual({ value: 2, goal: 0, level: 3 });
  });
});

describe("Konversion über alle Stufen", () => {
  const c = (maxStage: number): Contact => normalizeContact({ id: `c${Math.random()}`, name: "X", status: "neu", maxStage });

  it("nennt Anteil an der Stufe davor, am Start, Verlust und Engpass", () => {
    const list = [
      ...Array.from({ length: 4 }, () => c(0)),
      ...Array.from({ length: 6 }, () => c(1)),
      ...Array.from({ length: 6 }, () => c(2)),
      ...Array.from({ length: 2 }, () => c(3)),
      ...Array.from({ length: 2 }, () => c(5)),
    ];
    const { steps, bottleneck } = stageConversion(list);
    expect(steps.map((s) => s.value)).toEqual([20, 16, 10, 4, 2, 2]);
    expect(steps[1]).toMatchObject({ fromPrev: 16 / 20, fromStart: 16 / 20, lost: 4 });
    expect(steps[3]).toMatchObject({ fromPrev: 0.4, lost: 6 });
    expect(steps[5].fromStart).toBe(0.1);
    // Gespräch → Termin: 4 von 10 ist die kleinste Quote mit genug Kontakten davor.
    expect(bottleneck).toBe(3);
  });

  it("nennt ohne genug Kontakte keinen Engpass und teilt nicht durch 0", () => {
    const { steps, bottleneck } = stageConversion([]);
    expect(steps[0].fromStart).toBeNull();
    expect(steps[1].fromPrev).toBeNull();
    expect(bottleneck).toBeNull();
    expect(stageConversion([c(1), c(2), c(3)]).bottleneck).toBeNull();
  });
});
