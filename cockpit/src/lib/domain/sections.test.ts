import { describe, expect, it } from "vitest";
import { normalizePrefs } from "../store/prefs";
import { normalizeHidden, pageOf, SECTION_KEYS, SECTIONS, sectionsOf, withHidden, withShown } from "./sections";

describe("Bereiche der Seiten", () => {
  it("gehören je zu einer Seite und haben einen Namen", () => {
    for (const k of SECTION_KEYS) {
      expect(["analyse", "ziele"]).toContain(pageOf(k));
      expect(SECTIONS[k].name.length).toBeGreaterThan(2);
    }
    expect(sectionsOf("ziele")).toEqual([
      "ziele.fortschritt", "ziele.prognose", "ziele.zielrechner", "ziele.reflexion", "ziele.notizen", "ziele.rueckblicke", "ziele.monate",
    ]);
    // Namen sind je Seite eindeutig, sonst wären „ausblenden“ und „einblenden“ zweideutig.
    for (const page of ["analyse", "ziele"] as const) {
      const names = sectionsOf(page).map((k) => SECTIONS[k].name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("übernimmt nur bekannte Bereiche, ohne Doppelte, in der Reihenfolge der Seite", () => {
    expect(normalizeHidden(["ziele.prognose", "analyse.verlauf", "x.y", "ziele.prognose", 42, null])).toEqual(["analyse.verlauf", "ziele.prognose"]);
    expect(normalizeHidden("analyse.verlauf")).toEqual([]);
    expect(normalizeHidden(undefined)).toEqual([]);
  });

  it("blendet einzeln aus und ein und hält die Liste geordnet", () => {
    let h = withHidden([], "analyse.verlauf", true);
    h = withHidden(h, "analyse.kette", true);
    expect(h).toEqual(["analyse.kette", "analyse.verlauf"]);
    expect(withHidden(h, "analyse.kette", true)).toEqual(h);
    h = withHidden(h, "analyse.kette", false);
    expect(h).toEqual(["analyse.verlauf"]);
    expect(withHidden(h, "ziele.notizen", false)).toEqual(["analyse.verlauf"]);
  });

  it("„Alle einblenden“ gilt nur für die eigene Seite", () => {
    expect(withShown(["analyse.kette", "analyse.umsatz", "ziele.prognose"], ["analyse.kette", "analyse.umsatz"])).toEqual(["ziele.prognose"]);
    // Was die Liste gerade nicht zeigt (Expertenbereich, gesperrte Gruppe), bleibt ausgeblendet.
    expect(withShown(["analyse.kette", "analyse.drill", "analyse.umsatz"], ["analyse.kette"])).toEqual(["analyse.drill", "analyse.umsatz"]);
  });

  it("steht in den Einstellungen und übersteht Laden und Sichern", () => {
    expect(normalizePrefs({}).hiddenSections).toEqual([]);
    // „analyse.partner“ gab es nur mit der früheren Namensliste: fällt still weg.
    const p = normalizePrefs({ hiddenSections: ["ziele.monate", "kaputt", "analyse.partner", "analyse.umsatz"] });
    expect(p.hiddenSections).toEqual(["analyse.umsatz", "ziele.monate"]);
    expect(normalizePrefs(JSON.parse(JSON.stringify(p))).hiddenSections).toEqual(p.hiddenSections);
  });
});
