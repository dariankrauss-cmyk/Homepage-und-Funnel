import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PALETTES, derivePalette } from "./themes";

/**
 * Bis das Darstellungs-Skript läuft (oder ganz ohne JavaScript), gelten die
 * festen Farben in globals.css. Sie müssen genau das sein, was derivePalette()
 * für die Standard-Farbwelt erzeugt, sonst springen die Farben beim Laden.
 */
const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} fehlt in globals.css`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(color-scheme|--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const signature = PALETTES.find((p) => p.id === "signature")!;

describe("Feste Startfarben in globals.css", () => {
  it("entsprechen im Hellen der Farbwelt Signature", () => {
    expect(block(":root")).toMatchObject(derivePalette(signature.light, "light"));
  });

  it("entsprechen im Dunkeln der Farbwelt Signature, gewählt wie vom System", () => {
    const dark = derivePalette(signature.dark, "dark");
    expect(block(':root[data-theme="dark"]')).toMatchObject(dark);
    expect(block(':root:not([data-theme="light"])')).toMatchObject(dark);
  });
});
