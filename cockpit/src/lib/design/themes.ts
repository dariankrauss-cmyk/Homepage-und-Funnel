/**
 * Farbwelten. Jede Farbwelt beschreibt nur wenige Grundfarben je Modus
 * (Hintergrund, Fläche, Schrift, Akzent, Zweitfarbe). Alle übrigen Tokens
 * leitet derivePalette() daraus ab und sichert dabei die Kontraste.
 * Eine neue Farbwelt ist deshalb ein Eintrag in PALETTES, sonst nichts.
 *
 * Bedeutung der Farben im ganzen Produkt:
 * - Akzent (--gold, --s1): Ergebnis, Output, wichtigste Handlung.
 * - Zweitfarbe (--teal, --s2): Aktivität, Input, Fokus.
 */
import { alpha, contrast, ensureContrast, isHex, lightness, mix, onColor } from "./color";

export type Mode = "light" | "dark";
export type ModeSetting = Mode | "system";
export type PaletteId =
  | "signature" | "obsidian" | "executive" | "emerald" | "arctic"
  | "royal" | "crimson" | "champagne" | "minimal" | "custom";
export type Density = "compact" | "normal" | "airy";

export interface Seed {
  bg: string;
  surface: string;
  ink: string;
  /** Output, Ergebnis, Hauptakzent */
  accent: string;
  /** Input, Aktivität */
  accent2: string;
}

export interface PaletteDef {
  id: Exclude<PaletteId, "custom">;
  name: string;
  /** Kurz, welche Farben die Welt prägen. */
  colors: string;
  light: Seed;
  dark: Seed;
}

export const PALETTES: readonly PaletteDef[] = [
  {
    // Markenfarben: Schwarz #0B0D10, Gold #C5A059, Türkis #20B5A5, Weiß #F5F5F5.
    // Im hellen Modus dunkelt derivePalette Gold und Türkis so weit ab, wie der Kontrast verlangt.
    id: "signature", name: "Signature", colors: "Schwarz, Gold, Türkis",
    light: { bg: "#F5F5F5", surface: "#FFFFFF", ink: "#0B0D10", accent: "#C5A059", accent2: "#20B5A5" },
    dark: { bg: "#0B0D10", surface: "#14171C", ink: "#F5F5F5", accent: "#C5A059", accent2: "#20B5A5" },
  },
  {
    id: "obsidian", name: "Obsidian", colors: "Schwarz, Anthrazit, Silber",
    light: { bg: "#F1F2F4", surface: "#FFFFFF", ink: "#15171B", accent: "#3B414B", accent2: "#6F7C8E" },
    dark: { bg: "#08090B", surface: "#131519", ink: "#F0F2F5", accent: "#C8CED8", accent2: "#7F8C9E" },
  },
  {
    id: "executive", name: "Executive", colors: "Dunkelblau, Gold",
    light: { bg: "#F2F4F9", surface: "#FFFFFF", ink: "#0D1830", accent: "#9C7A1C", accent2: "#1F4FB5" },
    dark: { bg: "#070D1C", surface: "#0F182C", ink: "#EDF1FA", accent: "#CFA94A", accent2: "#6E9BF2" },
  },
  {
    id: "emerald", name: "Emerald", colors: "Dunkelgrün, Schwarz",
    light: { bg: "#F1F5F2", surface: "#FFFFFF", ink: "#0A1D14", accent: "#0E7A4C", accent2: "#3F7F86" },
    dark: { bg: "#050907", surface: "#0E1512", ink: "#EAF3EE", accent: "#33BE84", accent2: "#7FB9C0" },
  },
  {
    id: "arctic", name: "Arctic", colors: "Weiß, Eisblau, Silber",
    light: { bg: "#F3F7FA", surface: "#FFFFFF", ink: "#0F1B26", accent: "#1F78B4", accent2: "#6C7C8C" },
    dark: { bg: "#0A1117", surface: "#121B24", ink: "#EAF3FA", accent: "#7CC4F2", accent2: "#A7B4C1" },
  },
  {
    id: "royal", name: "Royal", colors: "Dunkelviolett, Schwarz",
    light: { bg: "#F5F3FA", surface: "#FFFFFF", ink: "#19122A", accent: "#6A3FC8", accent2: "#3C5FC4" },
    dark: { bg: "#08060E", surface: "#130F1E", ink: "#F1EDF8", accent: "#A584F0", accent2: "#7C9BEA" },
  },
  {
    id: "crimson", name: "Crimson", colors: "Schwarz, Bordeauxrot",
    light: { bg: "#F6F2F2", surface: "#FFFFFF", ink: "#1D0E11", accent: "#8C1D35", accent2: "#5E6B78" },
    dark: { bg: "#0A0708", surface: "#161012", ink: "#F5EEEF", accent: "#D0566D", accent2: "#A7B0BA" },
  },
  {
    id: "champagne", name: "Champagne", colors: "Beige, Creme, Gold",
    light: { bg: "#F5EFE4", surface: "#FFFCF6", ink: "#2A2317", accent: "#9A7425", accent2: "#5E7F7A" },
    dark: { bg: "#15120D", surface: "#1F1B14", ink: "#F5EEE2", accent: "#D6B066", accent2: "#9CB8B2" },
  },
  {
    id: "minimal", name: "Minimal", colors: "Schwarz und Weiß",
    light: { bg: "#F7F7F7", surface: "#FFFFFF", ink: "#0A0A0A", accent: "#0A0A0A", accent2: "#5C5C5C" },
    dark: { bg: "#000000", surface: "#0E0E0E", ink: "#F7F7F7", accent: "#F7F7F7", accent2: "#9A9A9A" },
  },
];

export const PALETTE_IDS: PaletteId[] = [...PALETTES.map((p) => p.id), "custom"];
export const paletteDef = (id: PaletteId): PaletteDef => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Eigene Farbwelt: zwei Farben und ein Grundton, der Rest wird abgeleitet. */
export interface CustomColors {
  accent: string;
  accent2: string;
  tone: "neutral" | "warm" | "cool";
}

const TONES: Record<CustomColors["tone"], { light: Omit<Seed, "accent" | "accent2">; dark: Omit<Seed, "accent" | "accent2"> }> = {
  neutral: { light: { bg: "#F5F5F4", surface: "#FFFFFF", ink: "#141416" }, dark: { bg: "#0A0A0B", surface: "#141416", ink: "#F3F3F2" } },
  warm: { light: { bg: "#F6F2EA", surface: "#FFFDF9", ink: "#211B12" }, dark: { bg: "#100D09", surface: "#1A1610", ink: "#F6F0E6" } },
  cool: { light: { bg: "#F2F5F9", surface: "#FFFFFF", ink: "#101826" }, dark: { bg: "#080C12", surface: "#111822", ink: "#EEF3F9" } },
};

/** Alle CSS-Variablen einer Farbwelt in einem Modus. */
export type Vars = Record<string, string>;

/** Mindestkontraste, die jede Farbwelt einhält (WCAG 2.2 AA, Schrift dunkler als nötig). */
export const MIN = { text: 7, muted: 5.5, faint: 4.5, ui: 3, onAccent: 4.5 } as const;

/** Leitet aus fünf Grundfarben alle Tokens ab, mit gesicherten Kontrasten. */
export function derivePalette(seed: Seed, mode: Mode): Vars {
  const dark = mode === "dark";
  const bg = seed.bg;
  const surface = seed.surface;
  const ink = ensureContrast(seed.ink, bg, MIN.text);
  const sf2 = dark ? mix(surface, ink, 0.035) : mix(surface, bg, 0.5);
  const sf3 = mix(bg, ink, dark ? 0.085 : 0.055);
  // Text muss auf allen Flächen lesbar bleiben, auch auf der dunkelsten.
  const worst = (fg: string) => [bg, surface, sf2].reduce((w, s) => (contrast(fg, s) < contrast(fg, w) ? s : w), bg);
  const readable = (fg: string, min: number) => {
    let out = fg;
    for (let i = 0; i < 3; i++) out = ensureContrast(out, worst(out), min);
    return out;
  };
  const ink2 = readable(mix(ink, bg, 0.2), 9);
  const muted = readable(mix(ink, bg, 0.42), MIN.muted);
  const faint = readable(mix(ink, bg, 0.55), MIN.faint);
  const line = mix(bg, ink, dark ? 0.15 : 0.12);
  const line2 = mix(bg, ink, dark ? 0.1 : 0.075);
  // Akzente sind Bedienelemente (3:1 auf allen Flächen) und tragen als Fläche
  // Schrift (4.5:1). Mitteltöne, auf denen weder Schwarz noch Weiß reicht,
  // werden in Richtung des Modus verschoben, das erhöht beide Kontraste.
  const ui = (c: string) => {
    const out = readable(c, MIN.ui);
    if (contrast(onColor(out), out) >= MIN.onAccent) return out;
    return ensureContrast(out, dark ? "#0B0B0C" : "#FFFFFF", MIN.onAccent);
  };
  const accent = ui(seed.accent);
  const accent2 = ui(seed.accent2);
  const soft = (c: string) => mix(surface, c, dark ? 0.2 : 0.13);
  const accentSoft = soft(accent);
  const accent2Soft = soft(accent2);
  const inkOn = (c: string, back: string) => ensureContrast(ensureContrast(c, back, 4.8), surface, 4.8);
  const semantic = dark
    ? { good: "#3DBA6A", warn: "#D69A26", crit: "#E2645A" }
    : { good: "#0F7F37", warn: "#9A6500", crit: "#B8332A" };
  const sem = Object.fromEntries(
    Object.entries(semantic).flatMap(([k, c]) => {
      const s = soft(c);
      return [[`--${k}`, inkOn(c, s)], [`--${k}-soft`, s]];
    }),
  );
  // Abstufung der Zweitfarbe für Trichter und Heatmaps: von zart zu kräftig.
  const ramp = [0.62, 0.46, 0.3, 0.14, 0].map((t) => mix(accent2, dark ? bg : surface, t));
  if (dark) ramp.reverse();
  const f = Object.fromEntries(ramp.map((c, i) => [`--f${i + 1}`, c]));
  const shadowBase = dark ? "#000000" : ink;
  return {
    "color-scheme": mode,
    "--bg": bg, "--surface": surface, "--sf2": sf2, "--sf3": sf3,
    "--ink": ink, "--ink2": ink2, "--muted": muted, "--faint": faint,
    "--line": line, "--line2": line2,
    "--gold": accent, "--gold-soft": accentSoft, "--gold-ink": inkOn(accent, accentSoft),
    "--teal": accent2, "--teal-soft": accent2Soft, "--teal-ink": inkOn(accent2, accent2Soft),
    ...sem,
    "--s1": accent, "--s2": accent2,
    ...f,
    "--grid": mix(surface, ink, dark ? 0.1 : 0.075),
    "--axis": mix(surface, ink, dark ? 0.26 : 0.22),
    "--onS1": onColor(accent), "--onS2": onColor(accent2),
    // Schrift und Haken auf Gut/Kritisch-Flächen: Die Signalfarben sind im hellen Modus dunkel, im dunklen hell.
    "--onSem": dark ? "#0B0B0C" : "#FFFFFF",
    "--ring": alpha(ink, dark ? 0.1 : 0.08),
    "--sh": dark ? `0 1px 2px ${alpha(shadowBase, 0.45)}` : `0 1px 2px ${alpha(shadowBase, 0.04)}, 0 2px 8px ${alpha(shadowBase, 0.05)}`,
    "--sh2": dark ? `0 14px 34px ${alpha(shadowBase, 0.55)}` : `0 2px 6px ${alpha(shadowBase, 0.05)}, 0 14px 34px ${alpha(shadowBase, 0.09)}`,
    "--glow": alpha(accent, dark ? 0.22 : 0.16),
  };
}

// ---------- Darstellung als Ganzes ----------

export const FONT_SCALES = [
  { v: 0.92, name: "Klein" },
  { v: 1, name: "Normal" },
  { v: 1.1, name: "Groß" },
  { v: 1.2, name: "Sehr groß" },
] as const;

export const DENSITIES: { id: Density; name: string; v: number }[] = [
  { id: "compact", name: "Kompakt", v: 0.72 },
  { id: "normal", name: "Normal", v: 1 },
  { id: "airy", name: "Großzügig", v: 1.3 },
];

export interface Look {
  palette: PaletteId;
  mode: ModeSetting;
  /** Eigener Akzent statt des Akzents der Farbwelt. */
  accent: string | null;
  custom: CustomColors;
  scale: number;
  density: Density;
}

export const DEFAULT_LOOK: Look = {
  palette: "signature",
  mode: "system",
  accent: null,
  custom: { accent: "#7C5CFF", accent2: "#20B5A5", tone: "neutral" },
  scale: 1,
  density: "normal",
};

/** Macht aus beliebigen gespeicherten Werten eine gültige Darstellung. */
export function normalizeLook(raw: unknown): Look {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const c = (o.custom && typeof o.custom === "object" ? o.custom : {}) as Record<string, unknown>;
  const palette = PALETTE_IDS.includes(o.palette as PaletteId) ? (o.palette as PaletteId) : DEFAULT_LOOK.palette;
  const mode = ["light", "dark", "system"].includes(o.mode as string) ? (o.mode as ModeSetting) : DEFAULT_LOOK.mode;
  const scale = FONT_SCALES.some((f) => f.v === o.scale) ? (o.scale as number) : 1;
  const density = DENSITIES.some((d) => d.id === o.density) ? (o.density as Density) : "normal";
  return {
    palette,
    mode,
    accent: isHex(o.accent) ? (o.accent as string).toUpperCase() : null,
    custom: {
      accent: isHex(c.accent) ? (c.accent as string).toUpperCase() : DEFAULT_LOOK.custom.accent,
      accent2: isHex(c.accent2) ? (c.accent2 as string).toUpperCase() : DEFAULT_LOOK.custom.accent2,
      tone: ["neutral", "warm", "cool"].includes(c.tone as string) ? (c.tone as CustomColors["tone"]) : "neutral",
    },
    scale,
    density,
  };
}

/** Grundfarben einer Darstellung in einem Modus, inklusive eigenem Akzent. */
export function seedOf(look: Look, mode: Mode): Seed {
  let seed: Seed;
  if (look.palette === "custom") {
    const tone = TONES[look.custom.tone][mode];
    seed = { ...tone, accent: look.custom.accent, accent2: look.custom.accent2 };
  } else {
    seed = paletteDef(look.palette)[mode];
  }
  return look.accent ? { ...seed, accent: look.accent } : seed;
}

export function lookVars(look: Look): { light: Vars; dark: Vars } {
  return { light: derivePalette(seedOf(look, "light"), "light"), dark: derivePalette(seedOf(look, "dark"), "dark") };
}

/** Grob, ob eine Farbe eher hell ist (für Vorschau-Bildchen). */
export const isLight = (hex: string) => lightness(hex) > 0.6;
