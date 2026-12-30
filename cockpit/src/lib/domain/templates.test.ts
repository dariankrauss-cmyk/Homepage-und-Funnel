import { describe, expect, it } from "vitest";
import { DEFAULT_ORDER, moveTile, normalizeTiles, tilesFromTemplate } from "../dashboard/tiles";
import { normalizePrefs } from "../store/prefs";
import { DEFAULT_TASKS } from "./tasks";
import { TEMPLATES, applyTemplateTasks, templateById } from "./templates";

describe("Vorlagen", () => {
  it("bietet alle sieben Tätigkeiten", () => {
    expect(TEMPLATES.map((t) => t.name)).toEqual([
      "Finanzberater", "Vertriebler", "Unternehmer", "Selbstständige", "Content Creator", "Personal Performance", "Individuelle Vorlage",
    ]);
    for (const t of TEMPLATES) expect(new Set(t.tasks.map((x) => x.id)).size, t.name).toBe(t.tasks.length);
  });

  it("archiviert statt zu löschen und übernimmt die Reihenfolge der Vorlage", () => {
    const { tasks, skipped } = applyTemplateTasks(DEFAULT_TASKS, templateById("vertrieb"), null);
    expect(skipped).toEqual([]);
    const active = tasks.filter((t) => !t.archived).map((t) => t.id);
    expect(active).toEqual(["calls", "online", "crm", "sport", "abschluss"]);
    expect(tasks.find((t) => t.id === "calls")?.target).toBe(25);
    // Was die Vorlage nicht kennt, bleibt archiviert erhalten.
    expect(tasks.find((t) => t.id === "ttv")).toMatchObject({ archived: true });
    expect(tasks).toHaveLength(DEFAULT_TASKS.length + 1);
  });

  it("hält die Aufgaben-Grenze des Tarifs ein und nennt, was fehlt", () => {
    const { tasks, skipped } = applyTemplateTasks(DEFAULT_TASKS, templateById("finanzberater"), 5);
    expect(tasks.filter((t) => !t.archived)).toHaveLength(5);
    expect(skipped).toEqual(["Morgenroutine", "Tagesabschluss & Reflexion", "Weiterbildung"]);
  });

  it("lässt bei der individuellen Vorlage alles, wie es ist", () => {
    expect(applyTemplateTasks(DEFAULT_TASKS, templateById("individuell"), 5).tasks).toEqual(DEFAULT_TASKS);
  });
});

describe("Dashboard-Anordnung", () => {
  it("ergänzt fehlende Kacheln und verwirft unbekannte", () => {
    const t = normalizeTiles([{ id: "heatmap", hidden: true }, { id: "gibtsnicht" }, { id: "heatmap" }]);
    expect(t.filter((x) => x.id === "heatmap")).toEqual([{ id: "heatmap", hidden: true }]);
    expect(t).toHaveLength(DEFAULT_ORDER.length);
    expect(new Set(t.map((x) => x.id)).size).toBe(DEFAULT_ORDER.length);
  });

  it("setzt neue Kacheln in eine gespeicherte Anordnung an ihren Platz statt ans Ende", () => {
    // Anordnung, wie sie vor Lagebild, Leistungskette und Erkenntnissen gespeichert wurde
    const old = ["briefing", "kpis", "scores", "activity", "results", "followups", "forecast", "today", "trend", "targets", "radar", "records", "heatmap", "achievements"]
      .map((id) => ({ id, hidden: id === "scores" }));
    const t = normalizeTiles(old);
    const ids = t.map((x) => x.id);
    // Lagebild nach vorn, Kette und Erkenntnisse hinter den Verlauf, „Sonstiges“ hinter die Disziplin
    expect(ids[0]).toBe("lage");
    expect(ids.slice(ids.indexOf("trend"), ids.indexOf("trend") + 3)).toEqual(["trend", "chain", "insights"]);
    expect(ids[ids.indexOf("heatmap") + 1]).toBe("misc");
    expect(t.filter((x) => ["lage", "chain", "insights", "misc"].includes(x.id)).every((x) => !x.hidden)).toBe(true);
    // Die eigene Reihenfolge und Sichtbarkeit der übrigen Kacheln bleibt; die frühere Kachel „Wiedervorlagen“ fällt weg.
    expect(ids).not.toContain("followups");
    expect(ids.filter((id) => !["lage", "chain", "insights", "misc"].includes(id))).toEqual(old.map((x) => x.id).filter((id) => id !== "followups"));
    expect(t.find((x) => x.id === "scores")?.hidden).toBe(true);
  });

  it("verschiebt Kacheln und baut Anordnungen aus Vorlagen", () => {
    const t = normalizeTiles([]);
    const moved = moveTile(t, 0, 2);
    expect(moved.slice(0, 3).map((x) => x.id)).toEqual(["results", "trend", "lage"]);
    expect(moveTile(t, 0, 99)).toEqual(t);
    const tpl = tilesFromTemplate(["kpis", "today"]);
    expect(tpl.slice(0, 2)).toEqual([{ id: "kpis", hidden: false }, { id: "today", hidden: false }]);
    expect(tpl.filter((x) => !x.hidden)).toHaveLength(2);
  });

  it("liest Einstellungen robust", () => {
    const p = normalizePrefs({ hiddenKpis: ["ttv", "quatsch"], template: "x", achievements: false });
    expect(p.hiddenKpis).toEqual(["ttv"]);
    expect(p.template).toBeNull();
    expect(p.achievements).toBe(false);
    expect(p.shortcuts).toBe(true);
    expect(p.onboarded).toBe(false);
    expect(p.sim).toEqual({});
  });

  it("behält eigene Zielrechner-Annahmen und verwirft ungültige", () => {
    const p = normalizePrefs({ sim: { closeRate: 0.3, talkRate: 4, revenuePerClient: -1 } });
    expect(p.sim).toEqual({ closeRate: 0.3 });
  });
});
