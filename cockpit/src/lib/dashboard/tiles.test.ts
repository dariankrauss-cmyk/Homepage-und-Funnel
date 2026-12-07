import { describe, expect, it } from "vitest";
import { DEFAULT_ORDER, tileSpans, type TileId } from "./tiles";

/** Summe je Zeile: so sieht man, ob irgendwo eine Lücke bleibt. */
function rows(spans: number[]) {
  const out: number[] = [];
  let cur = 0;
  for (const s of spans) {
    if (cur + s > 12) {
      out.push(cur);
      cur = 0;
    }
    cur += s;
    if (cur === 12) {
      out.push(cur);
      cur = 0;
    }
  }
  if (cur) out.push(cur);
  return out;
}

describe("Kachel-Raster", () => {
  it("setzt Tagesziel und Verlauf, Soll-Ist und Bereiche paarweise nebeneinander", () => {
    const ids: TileId[] = ["kpis", "today", "trend", "targets", "radar", "records"];
    expect(tileSpans(ids)).toEqual([12, 5, 7, 7, 5, 12]);
  });

  it("gibt einer allein stehenden Halbkachel die volle Breite", () => {
    expect(tileSpans(["kpis", "radar", "records"])).toEqual([12, 12, 12]);
    expect(tileSpans(["today"])).toEqual([12]);
  });

  it("teilt zwei gleiche Kacheln gleichmäßig und paart höchstens zwei", () => {
    expect(tileSpans(["today", "radar"])).toEqual([6, 6]);
    expect(tileSpans(["trend", "targets", "radar"])).toEqual([6, 6, 12]);
  });

  it("lässt in keiner Anordnung eine Lücke", () => {
    const pool: TileId[] = [...DEFAULT_ORDER];
    // Einfacher Zufall mit festem Startwert: wiederholbar.
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let n = 0; n < 200; n++) {
      const ids = pool.filter(() => rnd() > 0.3).sort(() => rnd() - 0.5);
      for (const r of rows(tileSpans(ids))) expect(r).toBe(12);
    }
  });
});
