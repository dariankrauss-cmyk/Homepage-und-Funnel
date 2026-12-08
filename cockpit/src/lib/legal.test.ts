import { describe, expect, it } from "vitest";
import { legalLinks } from "./legal";

describe("Rechtstexte", () => {
  it("baut alle Pflichtlinks aus der Adresse der Homepage", () => {
    const l = legalLinks("https://example.de/");
    expect(l.map((x) => x.name)).toEqual(["Impressum", "Datenschutz", "AGB", "Widerruf", "Verträge hier kündigen"]);
    expect(l[0].href).toBe("https://example.de/impressum");
    expect(l[4].href).toBe("https://example.de/kuendigen");
    expect(legalLinks("https://example.de/recht")[1].href).toBe("https://example.de/recht/datenschutz");
  });

  it("zeigt ohne gültige https-Adresse keine Links statt falscher", () => {
    expect(legalLinks(undefined)).toEqual([]);
    expect(legalLinks("")).toEqual([]);
    expect(legalLinks("http://example.de")).toEqual([]);
    expect(legalLinks("javascript:alert(1)")).toEqual([]);
    expect(legalLinks("https://exa mple.de")).toEqual([]);
  });
});
