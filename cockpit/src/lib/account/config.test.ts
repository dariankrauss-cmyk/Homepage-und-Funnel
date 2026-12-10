import { describe, expect, it } from "vitest";
import { siteUrl } from "./config";

describe("Adresse der Website für den Link zu /statistik/", () => {
  it("nimmt nur https-Adressen, ohne Schrägstrich am Ende", () => {
    expect(siteUrl("https://darian-krauss.de/")).toBe("https://darian-krauss.de");
    expect(siteUrl(" https://example.de/seite// ")).toBe("https://example.de/seite");
  });

  it("ohne oder mit unbrauchbarem Wert kein Link", () => {
    expect(siteUrl(undefined)).toBe("");
    expect(siteUrl("")).toBe("");
    expect(siteUrl("http://example.de")).toBe("");
    expect(siteUrl("javascript:alert(1)")).toBe("");
    expect(siteUrl("https://example.de/?x=1")).toBe("");
  });
});
