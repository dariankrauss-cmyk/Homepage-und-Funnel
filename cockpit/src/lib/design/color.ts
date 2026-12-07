/**
 * Farbrechnung für das Design-System: Mischen in OKLab (wahrnehmungsgleich),
 * Kontrast nach WCAG 2.2 und Anpassen einer Farbe, bis ein Mindestkontrast
 * erreicht ist. Ohne Abhängigkeiten, damit Server, Browser und Tests dieselbe
 * Rechnung nutzen.
 */

export type Rgb = [number, number, number];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function parseHex(hex: string): Rgb {
  const h = hex.trim().replace(/^#/, "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error(`Keine Farbe: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Rgb;
}

export const isHex = (v: unknown): v is string => typeof v === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());

export function toHex(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Relative Leuchtdichte nach WCAG. */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrastverhältnis 1 bis 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

type Lab = [number, number, number];

function toOklab(hex: string): Lab {
  const [r, g, b] = parseHex(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, a, b]: Lab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb: Rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return toHex(rgb.map((c) => fromLinear(clamp01(c))) as Rgb);
}

/** Mischt a mit t Anteilen von b (t = 0: a, t = 1: b). */
export function mix(a: string, b: string, t: number): string {
  const A = toOklab(a);
  const B = toOklab(b);
  return fromOklab([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/** Helligkeit in OKLab, 0 schwarz bis 1 weiß. */
export const lightness = (hex: string): number => toOklab(hex)[0];

/**
 * Hellt fg auf oder dunkelt es ab, bis es auf bg mindestens min Kontrast hat.
 * Farbton und Sättigung bleiben, so gut es geht.
 */
export function ensureContrast(fg: string, bg: string, min: number): string {
  if (contrast(fg, bg) >= min) return toHex(parseHex(fg));
  const lab = toOklab(fg);
  const darker = luminance(bg) > 0.18;
  let out = fg;
  for (let i = 1; i <= 100; i++) {
    const L = darker ? Math.max(0, lab[0] - i * 0.01) : Math.min(1, lab[0] + i * 0.01);
    // Je näher an Schwarz oder Weiß, desto weniger Buntheit verträgt die Farbe.
    const k = darker ? Math.min(1, L / Math.max(lab[0], 0.0001)) : Math.min(1, (1 - L) / Math.max(1 - lab[0], 0.0001));
    out = fromOklab([L, lab[1] * k, lab[2] * k]);
    if (contrast(out, bg) >= min) return out;
  }
  return darker ? "#000000" : "#FFFFFF";
}

/** Schwarz oder Weiß, je nachdem, was auf bg besser lesbar ist. */
export function onColor(bg: string, dark = "#0B0B0C", light = "#FFFFFF"): string {
  return contrast(dark, bg) >= contrast(light, bg) ? dark : light;
}

/** "rgba(r, g, b, a)" aus einer Hex-Farbe. */
export function alpha(hex: string, a: number): string {
  const [r, g, b] = parseHex(hex).map((c) => Math.round(c * 255));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
