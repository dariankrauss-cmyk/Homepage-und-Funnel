import { describe, expect, it } from "vitest";
import { countAxis } from "./scale";

describe("Y-Achse für Zählwerte", () => {
  it("zeigt bei wenigen Terminen nur ganze Zahlen, jede einmal", () => {
    expect(countAxis(0)).toEqual({ top: 1, ticks: [0, 1] });
    expect(countAxis(1)).toEqual({ top: 1, ticks: [0, 1] });
    expect(countAxis(3)).toEqual({ top: 3, ticks: [0, 1, 2, 3] });
    expect(countAxis(4)).toEqual({ top: 4, ticks: [0, 1, 2, 3, 4] });
  });

  it("rundet auf glatte Schritte", () => {
    expect(countAxis(5)).toEqual({ top: 6, ticks: [0, 2, 4, 6] });
    expect(countAxis(13)).toEqual({ top: 15, ticks: [0, 5, 10, 15] });
    expect(countAxis(1800)).toEqual({ top: 2000, ticks: [0, 500, 1000, 1500, 2000] });
    expect(countAxis(2750.5)).toEqual({ top: 3000, ticks: [0, 1000, 2000, 3000] });
  });

  it("hält ungültige Werte aus", () => {
    expect(countAxis(Number.NaN)).toEqual({ top: 1, ticks: [0, 1] });
    expect(countAxis(-5)).toEqual({ top: 1, ticks: [0, 1] });
    expect(countAxis(Number.POSITIVE_INFINITY)).toEqual({ top: 1, ticks: [0, 1] });
  });

  it("deckt jeden Wert ab, mit höchstens fünf verschiedenen ganzen Teilstrichen", () => {
    for (let m = 0; m <= 20000; m += m < 200 ? 1 : 37) {
      const { top, ticks } = countAxis(m);
      expect(top).toBeGreaterThanOrEqual(m);
      expect(ticks.at(-1)).toBe(top);
      expect(ticks.length).toBeLessThanOrEqual(5);
      expect(new Set(ticks).size).toBe(ticks.length);
      for (const t of ticks) expect(Number.isInteger(t)).toBe(true);
    }
  });
});
