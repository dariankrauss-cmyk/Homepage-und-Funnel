import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { NAV } from "@/components/nav";
import { BY_HASH, toHash } from "./navigation";

// Die Vorschau auf claude.ai kennt nur #namen. Fehlt einer, führt ein Klick
// aus der Vorschau hinaus statt auf die Seite.
describe("Vorschau-Navigation", () => {
  it("jede Seite der Navigation hat einen #namen", () => {
    for (const n of NAV) expect(toHash(n.href), n.href).toMatch(/^#[a-z]+$/);
  });

  it("jede Seite der Vorschau ist über einen #namen erreichbar", () => {
    const main = fs.readFileSync(new URL("../main.tsx", import.meta.url), "utf8");
    const paths = [...main.matchAll(/^\s*"(\/cockpit[^"]*)":/gm)].map((m) => m[1]);
    expect(paths).toContain("/cockpit/website");
    for (const p of paths) expect(Object.values(BY_HASH), p).toContain(p);
  });

  it("Abfrageparameter hängen am #namen", () => {
    expect(toHash("/cockpit/tarif?plan=plus")).toBe("#tarif?plan=plus");
    expect(toHash("/cockpit/website")).toBe("#website");
  });
});
