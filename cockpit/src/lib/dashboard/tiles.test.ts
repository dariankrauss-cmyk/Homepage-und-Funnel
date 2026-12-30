import { describe, expect, it } from "vitest";
import { TEMPLATES } from "../domain/templates";
import {
  added, DEFAULT_ORDER, inView, KPI_IDS, kpiLabel, moveNextTo, normalizeTiles, removed, resized, sizeOf, TILE_IDS, TILES, widgetSpans,
  type GridCols, type TileState, type WidgetSize,
} from "./tiles";

/** Summe je Zeile: so sieht man, ob irgendwo eine Lücke bleibt. */
function rows(spans: number[], cols: number) {
  const out: number[] = [];
  let cur = 0;
  for (const s of spans) {
    expect(cur + s).toBeLessThanOrEqual(cols);
    cur += s;
    if (cur === cols) {
      out.push(cur);
      cur = 0;
    }
  }
  if (cur) out.push(cur);
  return out;
}

const sizesOf = (ids: readonly string[]) => ids.map((id) => TILES[id as keyof typeof TILES].size as WidgetSize);

describe("Widget-Raster", () => {
  it("setzt am Rechner vier kleine, zwei mittlere oder ein großes Widget in eine Zeile", () => {
    expect(widgetSpans(["s", "s", "s", "s"], 4)).toEqual([1, 1, 1, 1]);
    expect(widgetSpans(["m", "s", "s", "l"], 4)).toEqual([2, 1, 1, 4]);
    expect(widgetSpans(["l"], 4)).toEqual([4]);
  });

  it("füllt eine angefangene Zeile mit dem letzten Widget der Zeile", () => {
    // mittel + klein, dann passt mittel nicht mehr: das kleine wird breiter
    expect(widgetSpans(["m", "s", "m"], 4)).toEqual([2, 2, 4]);
    expect(widgetSpans(["s", "l"], 4)).toEqual([4, 4]);
    expect(widgetSpans(["s"], 4)).toEqual([4]);
  });

  it("zeigt am Handy zwei kleine nebeneinander, mittel und groß über die ganze Breite", () => {
    expect(widgetSpans(["s", "s", "m", "l"], 2)).toEqual([1, 1, 2, 2]);
    expect(widgetSpans(["s", "m", "s"], 2)).toEqual([2, 2, 2]);
  });

  it("lässt in keiner Anordnung und keiner Größe eine Lücke", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const pick = (): WidgetSize => (["s", "m", "l"] as const)[Math.floor(rnd() * 3)];
    for (let n = 0; n < 300; n++) {
      const sizes = Array.from({ length: 1 + Math.floor(rnd() * 14) }, pick);
      for (const cols of [4, 2] as GridCols[]) {
        const spans = widgetSpans(sizes, cols);
        expect(spans).toHaveLength(sizes.length);
        for (const r of rows(spans, cols)) expect(r).toBe(cols);
      }
    }
  });

  it("ergibt mit den Standardgrößen volle Zeilen, ohne gestreckte Widgets", () => {
    const compact = DEFAULT_ORDER.filter((id) => TILES[id].level < 3);
    const unstretched = (ids: string[]) => widgetSpans(sizesOf(ids), 4).every((w, i) => w === { s: 1, m: 2, l: 4 }[sizesOf(ids)[i]]);
    expect(unstretched(compact)).toBe(true);
    expect(unstretched(DEFAULT_ORDER)).toBe(true);
    // Die Vorlage für Finanzberatung ebenso
    const fb = TEMPLATES.find((t) => t.id === "finanzberater")!.tiles;
    expect(unstretched(fb.filter((id) => TILES[id].level < 3))).toBe(true);
    expect(unstretched(fb)).toBe(true);
  });
});

describe("Widget-Anordnung", () => {
  const base = () => normalizeTiles([]);

  it("kennt jedes Widget genau einmal, mit Symbol, Größe und Ebene", () => {
    expect([...DEFAULT_ORDER].sort()).toEqual([...TILE_IDS].sort());
    for (const id of TILE_IDS) {
      expect(TILES[id].icon, id).toBeTruthy();
      expect(["s", "m", "l"]).toContain(TILES[id].size);
    }
    // Jede Vorlage nennt nur bekannte Widgets, jedes höchstens einmal, und zeigt „Sonstiges“.
    for (const t of TEMPLATES) {
      expect(new Set(t.tiles).size, t.name).toBe(t.tiles.length);
      if (t.tiles.length) expect(t.tiles, t.name).toContain("misc");
    }
  });

  it("liest Größe und „selbst hinzugefügt“ und verwirft Unsinn", () => {
    const t = normalizeTiles([
      { id: "trend", hidden: false, size: "l" },
      { id: "scores", hidden: false, pinned: true, size: "riesig" },
      { id: "kpis", hidden: true, pinned: "ja" },
    ]);
    expect(t.find((x) => x.id === "trend")).toEqual({ id: "trend", hidden: false, size: "l" });
    expect(t.find((x) => x.id === "scores")).toEqual({ id: "scores", hidden: false, pinned: true });
    expect(t.find((x) => x.id === "kpis")).toEqual({ id: "kpis", hidden: true });
    expect(sizeOf(t.find((x) => x.id === "scores")!)).toBe("m");
  });

  it("verwirft das frühere Widget „Wiedervorlagen“ und setzt neue Widgets an ihren Platz", () => {
    const old = ["lage", "chain", "insights", "followups", "trend", "heatmap", "briefing", "kpis"].map((id) => ({ id, hidden: false }));
    const ids = normalizeTiles(old).map((x) => x.id);
    expect(ids).not.toContain("followups");
    expect(ids.slice(0, 9)).toEqual(["lage", "results", "chain", "insights", "trend", "heatmap", "misc", "briefing", "scores"]);
    expect([...ids].sort()).toEqual([...TILE_IDS].sort());
  });

  it("verschiebt vor oder hinter ein anderes Widget und lässt den Rest stehen", () => {
    const t = base();
    const ids = (l: TileState[]) => l.map((x) => x.id).slice(0, 5);
    expect(ids(t)).toEqual(["lage", "results", "trend", "chain", "insights"]);
    expect(ids(moveNextTo(t, "chain", "lage", false))).toEqual(["chain", "lage", "results", "trend", "insights"]);
    expect(ids(moveNextTo(t, "lage", "trend", true))).toEqual(["results", "trend", "lage", "chain", "insights"]);
    expect(moveNextTo(t, "lage", "lage", true)).toEqual(t);
  });

  it("ändert die Größe stufenweise und bleibt an den Grenzen", () => {
    const t = base();
    const size = (l: TileState[], id: string) => sizeOf(l.find((x) => x.id === id)!);
    expect(size(resized(t, "results", 1), "results")).toBe("m");
    expect(size(resized(resized(t, "results", 1), "results", 1), "results")).toBe("l");
    expect(resized(t, "results", -1)).toEqual(t);
    expect(resized(t, "chain", 1)).toEqual(t);
  });

  it("entfernt ohne die Größe zu vergessen und fügt sichtbar hinter dem letzten Widget ein", () => {
    let t = resized(base(), "trend", 1);
    t = removed(t, "trend");
    expect(t.find((x) => x.id === "trend")).toEqual({ id: "trend", hidden: true, size: "m" });
    t = added(t, "trend", "misc");
    const i = t.findIndex((x) => x.id === "trend");
    expect(t[i - 1].id).toBe("misc");
    expect(t[i]).toEqual({ id: "trend", hidden: false, size: "m", pinned: true });
    expect(added(base(), "records", null).at(-1)).toEqual({ id: "records", hidden: false, pinned: true });
  });

  it("zeigt kompakt Ebene 1 und 2 und was jemand selbst hinzugefügt hat", () => {
    expect(inView({ id: "lage", hidden: false }, false)).toBe(true);
    expect(inView({ id: "scores", hidden: false }, false)).toBe(false);
    expect(inView({ id: "scores", hidden: false, pinned: true }, false)).toBe(true);
    expect(inView({ id: "scores", hidden: false }, true)).toBe(true);
  });
});

describe("Kennzahlen", () => {
  it("nennen die beiden Abschlussfelder mit deinen Begriffen", () => {
    expect(kpiLabel("clients")).toBe("Mandanten");
    expect(kpiLabel("partners", { names: { partners: "Partner" }, extra: [], removed: [] })).toBe("Partner");
    expect(kpiLabel("appointments", { names: { clients: "Kunden" }, extra: [], removed: [] })).toBe("Vereinbarte Termine");
    expect(KPI_IDS).not.toContain("followups");
  });
});
