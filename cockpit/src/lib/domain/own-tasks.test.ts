import { describe, expect, it } from "vitest";
import {
  OWN_TASK_LIMITS, activeTaskNamed, cleanTarget, cleanTaskName, freeSuggestions, isOwnCategory, newTaskId, takenHint, withOwnTask,
} from "./own-tasks";
import { DEFAULT_TASKS, currentTaskList, reviseTasks, tasksOn, initialVersions, type Task } from "./tasks";

const list = (): Task[] => DEFAULT_TASKS.map((t) => ({ ...t }));

describe("Eigene Felder unter Gesundheit und Entwicklung", () => {
  it("gibt es nur in diesen beiden Bereichen", () => {
    expect(isOwnCategory("gesundheit")).toBe(true);
    expect(isOwnCategory("entwicklung")).toBe(true);
    expect(isOwnCategory("business")).toBe(false);
    expect(isOwnCategory("routine")).toBe(false);
  });

  it("legt ein Feld zum Abhaken an, als persönliche Aufgabe am Ende der Liste", () => {
    const r = withOwnTask(list(), { name: "  Meditation  ", category: "gesundheit" }, "tabc12345");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r).toMatchObject({ id: "tabc12345", name: "Meditation", revived: false });
    expect(r.next).toHaveLength(DEFAULT_TASKS.length + 1);
    expect(r.next.at(-1)).toEqual({
      id: "tabc12345", name: "Meditation", kind: "check", target: 1, category: "gesundheit", area: "personal", weight: 1, archived: false,
    });
    // Die übrigen Aufgaben bleiben, wie sie waren.
    expect(r.next.slice(0, -1)).toEqual(list());
  });

  it("mit Tagesziel über 1 wird hochgezählt statt abgehakt", () => {
    const r = withOwnTask(list(), { name: "Seiten lesen", category: "entwicklung", target: 20 }, "tseiten01");
    expect(r.ok && r.next.at(-1)).toMatchObject({ kind: "count", target: 20, category: "entwicklung" });
  });

  it("lehnt leere und doppelte Namen ab und sagt, wo es den Namen schon gibt", () => {
    expect(withOwnTask(list(), { name: "   ", category: "gesundheit" }, "t1")).toEqual({ ok: false, reason: "empty" });
    const r = withOwnTask(list(), { name: "  weiterBILDUNG ", category: "gesundheit" }, "t1");
    expect(r).toMatchObject({ ok: false, reason: "taken", existing: { id: "lernen" } });
    if (!r.ok && r.reason === "taken") expect(takenHint(r.existing)).toBe("„Weiterbildung“ steht schon unter Entwicklung.");
  });

  it("holt eine archivierte Aufgabe gleichen Namens zurück, statt eine zweite anzulegen", () => {
    const tasks = list().map((t) => (t.id === "lernen" ? { ...t, archived: true, weight: 2 } : t));
    const r = withOwnTask(tasks, { name: "weiterbildung", category: "gesundheit", target: 3 }, "tneu00001");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r).toMatchObject({ id: "lernen", revived: true });
    expect(r.next).toHaveLength(tasks.length);
    // Name wie eingegeben, Bereich und Tagesziel aus dem Formular, das Gewicht bleibt.
    expect(r.next.find((t) => t.id === "lernen")).toEqual({
      id: "lernen", name: "weiterbildung", kind: "count", target: 3, category: "gesundheit", area: "personal", weight: 2, archived: false,
    });
  });

  it("holt keinen archivierten Akquise-Kanal unter Gesundheit zurück", () => {
    const tasks = list().map((t) => (t.id === "calls" ? { ...t, archived: true } : t));
    const r = withOwnTask(tasks, { name: "Calls", category: "gesundheit" }, "tcalls001");
    expect(r).toMatchObject({ ok: true, id: "tcalls001", revived: false });
    if (r.ok) expect(r.next.find((t) => t.id === "calls")).toMatchObject({ archived: true, category: "business" });
  });

  it("begrenzt Namen und Tagesziel", () => {
    expect(cleanTaskName(`  ${"x".repeat(60)}  `)).toHaveLength(OWN_TASK_LIMITS.name);
    expect(cleanTaskName("Zwei\n  Zeilen\tText")).toBe("Zwei Zeilen Text");
    expect(cleanTaskName(42)).toBe("");
    expect([cleanTarget(0), cleanTarget(-3), cleanTarget(2.6), cleanTarget(500), cleanTarget("abc"), cleanTarget("")]).toEqual([1, 1, 3, 99, 1, 1]);
  });

  it("findet aktive Namen ohne Rücksicht auf Groß- und Kleinschreibung, archivierte nicht", () => {
    const tasks = list().map((t) => (t.id === "sport" ? { ...t, archived: true } : t));
    expect(activeTaskNamed(tasks, "SPORT")).toBeUndefined();
    expect(activeTaskNamed(tasks, " online-akquise ")?.id).toBe("online");
    expect(activeTaskNamed(tasks, "")).toBeUndefined();
  });

  it("schlägt nur Namen vor, die noch frei sind", () => {
    const withLesen = [...list(), { ...list()[0], id: "tlesen001", name: "lesen", category: "entwicklung" as const }];
    expect(freeSuggestions(withLesen, "entwicklung")).not.toContain("Lesen");
    expect(freeSuggestions(list(), "gesundheit")).toContain("Meditation");
  });

  it("vergibt jedes Mal eine neue, gültige Kennung", () => {
    const ids = new Set(Array.from({ length: 50 }, newTaskId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^t[0-9a-f]{8}$/);
  });

  it("ein neues Feld zählt erst ab heute; der Vortag bleibt, wie er war", () => {
    const today = "2026-12-30";
    const versions = initialVersions(DEFAULT_TASKS);
    const r = withOwnTask(currentTaskList(versions, today), { name: "Meditation", category: "gesundheit" }, "tmed00001");
    if (!r.ok) throw new Error("nicht angelegt");
    const next = reviseTasks(versions, r.next, today);
    expect(tasksOn(next, "2026-12-29").map((t) => t.id)).not.toContain("tmed00001");
    expect(tasksOn(next, today).map((t) => t.id)).toContain("tmed00001");
    expect(tasksOn(next, "2027-01-02").map((t) => t.id)).toContain("tmed00001");
  });
});
