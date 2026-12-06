import { describe, expect, it } from "vitest";
import { dayPerf, type Days } from "./performance";
import { pct1 } from "./format";
import {
  BASE_DATE, currentTaskList, initialVersions, normalizeTask, reviseTasks, tasksOn,
  versionsFromSnapshots, type Task,
} from "./tasks";

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, name: id, kind: "count", target: 1, category: "business", area: "input", weight: 1, archived: false, ...over,
});

/** Aufgabe A mit Gewicht 2 und Tagessoll 10, dazu Aufgaben mit Gewicht 12, alle leer. */
const setup = () => [
  task("a", { target: 10, weight: 2 }),
  task("b", { kind: "check", weight: 3 }),
  task("c", { kind: "check", weight: 3 }),
  task("d", { kind: "check", weight: 3 }),
  task("e", { kind: "check", weight: 3 }),
];

describe("Fehler 5: Konfigurationsänderungen verfälschen nicht die Vergangenheit", () => {
  it("ein gesenktes Tagessoll lässt den Vortag bei 7,1 % statt 14,3 %", () => {
    const past = "2026-11-20";
    const today = "2026-12-06";
    const days: Days = { [past]: { counts: { a: 5 } }, [today]: { counts: { a: 5 } } };
    let versions = initialVersions(setup());
    expect(pct1(dayPerf({ versions, days }, past))).toBe("7,1 %");

    const edited = currentTaskList(versions, today).map((t) => (t.id === "a" ? { ...t, target: 5 } : t));
    versions = reviseTasks(versions, edited, today);

    expect(pct1(dayPerf({ versions, days }, past))).toBe("7,1 %");
    expect(pct1(dayPerf({ versions, days }, today))).toBe("14,3 %");
  });

  it("es gibt immer einen Ausgangsstand vor der ersten Änderung", () => {
    const v = reviseTasks(initialVersions(setup()), setup().map((t) => ({ ...t, target: 3 })), "2026-12-06");
    const a = v.filter((x) => x.id === "a").map((x) => [x.validFrom, x.target]);
    expect(a).toEqual([[BASE_DATE, 10], ["2026-12-06", 3]]);
  });

  it("die erste Speicherung überhaupt wird zum Ausgangsstand", () => {
    const v = reviseTasks([], setup(), "2026-12-06");
    expect(v.every((x) => x.validFrom === BASE_DATE)).toBe(true);
  });

  it("mehrere Änderungen am selben Tag ersetzen die Fassung des Tages", () => {
    let v = initialVersions(setup());
    v = reviseTasks(v, currentTaskList(v, "2026-12-06").map((t) => ({ ...t, target: 4 })), "2026-12-06");
    v = reviseTasks(v, currentTaskList(v, "2026-12-06").map((t) => ({ ...t, name: t.name + "!" })), "2026-12-06");
    expect(v.filter((x) => x.id === "a")).toHaveLength(2);
    expect(tasksOn(v, "2026-12-06").find((t) => t.id === "a")).toMatchObject({ target: 4, name: "a!" });
  });

  it("unveränderte Aufgaben bekommen keine neue Fassung", () => {
    const v0 = initialVersions(setup());
    const v1 = reviseTasks(v0, currentTaskList(v0, "2026-12-06"), "2026-12-06");
    expect(v1).toHaveLength(v0.length);
  });

  it("eine neue Aufgabe zählt erst ab ihrem Tag", () => {
    const days: Days = { "2026-12-01": { counts: { a: 10, b: 1, c: 1, d: 1, e: 1 } } };
    let v = initialVersions(setup());
    v = reviseTasks(v, [...currentTaskList(v, "2026-12-06"), task("neu", { kind: "check" })], "2026-12-06");
    expect(dayPerf({ versions: v, days }, "2026-12-01")).toBe(1);
    expect(tasksOn(v, "2026-12-06").map((t) => t.id)).toContain("neu");
  });

  it("eine entfernte Aufgabe wird ab heute archiviert, früher zählt sie weiter", () => {
    let v = initialVersions(setup());
    v = reviseTasks(v, currentTaskList(v, "2026-12-06").filter((t) => t.id !== "e"), "2026-12-06");
    expect(tasksOn(v, "2026-12-05").map((t) => t.id)).toContain("e");
    expect(tasksOn(v, "2026-12-06").map((t) => t.id)).not.toContain("e");
  });
});

describe("normalizeTask", () => {
  it("versteht die Kurzschlüssel des Prototyps", () => {
    expect(normalizeTask({ id: "x", n: "Calls", s: 3, k: "count", cat: "business", area: "input", w: 2 }, 0)).toEqual({
      id: "x", name: "Calls", kind: "count", target: 3, category: "business", area: "input", weight: 2, archived: false,
    });
  });
  it("eine Haken-Aufgabe hat immer Tagessoll 1", () => {
    expect(normalizeTask({ id: "x", n: "Sport", s: 5, k: "check" }, 0).target).toBe(1);
  });
  it("fehlende Felder kommen von der Prototyp-Aufgabe an gleicher Stelle", () => {
    expect(normalizeTask({}, 5)).toMatchObject({ id: "online", name: "Online-Akquise", target: 10, kind: "count" });
  });
});

describe("versionsFromSnapshots", () => {
  it("die früheste Fassung gilt für alles davor, spätere ab ihrem Tag", () => {
    const v = versionsFromSnapshots(
      {
        "2026-10-01": [{ id: "a", n: "A", s: 10, k: "count" }],
        "2026-11-15": [{ id: "a", n: "A", s: 5, k: "count" }, { id: "b", n: "B", k: "check" }],
      },
      [],
    );
    expect(tasksOn(v, "2026-01-01").map((t) => [t.id, t.target])).toEqual([["a", 10]]);
    expect(tasksOn(v, "2026-11-15").map((t) => [t.id, t.target])).toEqual([["a", 5], ["b", 1]]);
  });
  it("ohne Fassungen gilt die aktuelle Liste ab dem Ausgangsstand", () => {
    const v = versionsFromSnapshots({}, [task("a")]);
    expect(v).toEqual([{ ...task("a"), validFrom: BASE_DATE, position: 0 }]);
  });
});
