import { describe, expect, it } from "vitest";
import { alpha, contrast, ensureContrast, isHex, lightness, mix, onColor, parseHex, toHex } from "./color";

describe("Farbrechnung", () => {
  it("liest und schreibt Hex-Farben", () => {
    expect(parseHex("#fff")).toEqual([1, 1, 1]);
    expect(toHex(parseHex("#a8831b"))).toBe("#A8831B");
    expect(isHex("#12AB9f")).toBe(true);
    expect(isHex("#12AB9")).toBe(false);
    expect(isHex("red")).toBe(false);
    expect(isHex(42)).toBe(false);
    expect(() => parseHex("#xyz")).toThrow();
  });

  it("berechnet Kontraste wie WCAG", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    // Bekannter Referenzwert: #767676 auf Weiß knapp über 4.5
    expect(contrast("#767676", "#FFFFFF")).toBeGreaterThan(4.5);
    expect(contrast("#777777", "#FFFFFF")).toBeLessThan(4.5);
  });

  it("mischt in OKLab und trifft die Enden genau", () => {
    expect(mix("#A8831B", "#00938B", 0)).toBe("#A8831B");
    expect(mix("#A8831B", "#00938B", 1)).toBe("#00938B");
    const mid = mix("#000000", "#FFFFFF", 0.5);
    expect(lightness(mid)).toBeCloseTo(0.5, 2);
  });

  it("passt Farben an, bis der Mindestkontrast stimmt", () => {
    const gold = "#C9A54A";
    expect(contrast(gold, "#FFFFFF")).toBeLessThan(4.5);
    const darker = ensureContrast(gold, "#FFFFFF", 4.5);
    expect(contrast(darker, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    const lighter = ensureContrast("#3B2A0A", "#0A0A0B", 7);
    expect(contrast(lighter, "#0A0A0B")).toBeGreaterThanOrEqual(7);
    // Was schon reicht, bleibt unverändert.
    expect(ensureContrast("#000000", "#FFFFFF", 4.5)).toBe("#000000");
  });

  it("wählt die lesbare Schrift auf Farbe und schreibt rgba", () => {
    expect(onColor("#FFFFFF")).toBe("#0B0B0C");
    expect(onColor("#101010")).toBe("#FFFFFF");
    expect(alpha("#FF0000", 0.5)).toBe("rgba(255, 0, 0, 0.5)");
  });
});
