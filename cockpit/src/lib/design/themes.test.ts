import { describe, expect, it } from "vitest";
import { contrast } from "./color";
import { DEFAULT_LOOK, MIN, PALETTES, derivePalette, lookVars, normalizeLook, seedOf, type Look, type Mode } from "./themes";

const MODES: Mode[] = ["light", "dark"];

function checkVars(v: Record<string, string>, label: string) {
  const surfaces = [v["--bg"], v["--surface"], v["--sf2"]];
  for (const s of surfaces) {
    expect(contrast(v["--ink"], s), `${label}: Schrift`).toBeGreaterThanOrEqual(MIN.text - 0.01);
    expect(contrast(v["--muted"], s), `${label}: gedämpfte Schrift`).toBeGreaterThanOrEqual(MIN.muted - 0.01);
    expect(contrast(v["--faint"], s), `${label}: leise Schrift`).toBeGreaterThanOrEqual(MIN.faint - 0.01);
    expect(contrast(v["--gold"], s), `${label}: Akzent als Bedienelement`).toBeGreaterThanOrEqual(MIN.ui - 0.01);
    expect(contrast(v["--teal"], s), `${label}: Zweitfarbe als Bedienelement`).toBeGreaterThanOrEqual(MIN.ui - 0.01);
  }
  for (const k of ["gold", "teal", "good", "warn", "crit"]) {
    const ink = k === "gold" || k === "teal" ? v[`--${k}-ink`] : v[`--${k}`];
    expect(contrast(ink, v[`--${k}-soft`]), `${label}: ${k} auf eigener Fläche`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ink, v["--surface"]), `${label}: ${k} auf Karte`).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(v["--onS1"], v["--s1"]), `${label}: Schrift auf Akzent`).toBeGreaterThanOrEqual(MIN.onAccent);
  expect(contrast(v["--onS2"], v["--s2"]), `${label}: Schrift auf Zweitfarbe`).toBeGreaterThanOrEqual(MIN.onAccent);
  // Schrift auf gefüllten Statusflächen (Löschen-Knopf, erledigte Aufgabe)
  expect(contrast(v["--onSem"], v["--good"]), `${label}: Schrift auf Erfolgsfarbe`).toBeGreaterThanOrEqual(4.5);
  expect(contrast(v["--onSem"], v["--crit"]), `${label}: Schrift auf Warnfarbe`).toBeGreaterThanOrEqual(4.5);
  for (const [k, val] of Object.entries(v)) {
    // Nur sichere Werte, damit sie gefahrlos in ein style-Element dürfen.
    expect(val, k).toMatch(/^[#a-zA-Z0-9 ,.()%-]+$/);
  }
}

describe("Farbwelten", () => {
  it("bietet die neun Farbwelten mit eindeutigen Namen", () => {
    expect(PALETTES.map((p) => p.name)).toEqual([
      "Signature", "Obsidian", "Executive", "Emerald", "Arctic", "Royal", "Crimson", "Champagne", "Minimal",
    ]);
  });

  for (const p of PALETTES) {
    for (const mode of MODES) {
      it(`${p.name} ${mode === "light" ? "hell" : "dunkel"} hält alle Kontraste ein`, () => {
        checkVars(derivePalette(p[mode], mode), `${p.name}/${mode}`);
      });
    }
  }

  it("hält die Kontraste auch bei eigenen, schwierigen Akzentfarben", () => {
    for (const accent of ["#FFFF00", "#00FF00", "#FFFFFF", "#000000", "#777777", "#FF00FF"]) {
      for (const palette of ["signature", "arctic", "champagne", "custom"] as const) {
        const look: Look = { ...DEFAULT_LOOK, palette, accent, custom: { accent, accent2: accent, tone: "warm" } };
        const v = lookVars(look);
        checkVars(v.light, `${palette}/${accent}/hell`);
        checkVars(v.dark, `${palette}/${accent}/dunkel`);
      }
    }
  });

  it("startet mit den Markenfarben Schwarz, Gold, Türkis und Weiß", () => {
    const sig = PALETTES.find((p) => p.id === "signature")!;
    expect(sig.dark).toMatchObject({ bg: "#0B0D10", ink: "#F5F5F5", accent: "#C5A059", accent2: "#20B5A5" });
    expect(sig.light).toMatchObject({ bg: "#F5F5F5", ink: "#0B0D10", accent: "#C5A059", accent2: "#20B5A5" });
    expect(DEFAULT_LOOK.palette).toBe("signature");
    // Im Dunkeln bleiben Gold und Türkis unverändert, im Hellen werden sie für Lesbarkeit abgedunkelt.
    const dark = derivePalette(sig.dark, "dark");
    expect([dark["--gold"], dark["--teal"]]).toEqual(["#C5A059", "#20B5A5"]);
  });

  it("übernimmt einen eigenen Akzent in jede Farbwelt", () => {
    const look = normalizeLook({ palette: "executive", accent: "#7c5cff" });
    expect(seedOf(look, "dark").accent).toBe("#7C5CFF");
    expect(seedOf(look, "dark").accent2).toBe(PALETTES.find((p) => p.id === "executive")!.dark.accent2);
  });
});

describe("Gespeicherte Darstellung", () => {
  it("ersetzt ungültige Werte durch die Grundeinstellung", () => {
    expect(normalizeLook(null)).toEqual(DEFAULT_LOOK);
    expect(normalizeLook("x")).toEqual(DEFAULT_LOOK);
    const look = normalizeLook({
      palette: "neon", mode: "bunt", accent: "javascript:alert(1)", scale: 5, density: "eng",
      custom: { accent: "#123", accent2: "</style>", tone: "pink" },
    });
    expect(look.palette).toBe("signature");
    expect(look.mode).toBe("system");
    expect(look.accent).toBeNull();
    expect(look.scale).toBe(1);
    expect(look.density).toBe("normal");
    expect(look.custom).toEqual({ accent: "#123", accent2: DEFAULT_LOOK.custom.accent2, tone: "neutral" });
  });

  it("behält gültige Werte", () => {
    const raw = { palette: "royal", mode: "dark", accent: null, scale: 1.1, density: "compact", custom: DEFAULT_LOOK.custom };
    expect(normalizeLook(raw)).toEqual(raw);
  });
});
