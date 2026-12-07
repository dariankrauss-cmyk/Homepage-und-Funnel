import { describe, expect, it } from "vitest";
import { MAX_LOGO, isLogo, normalizeBrand } from "./brand";

describe("Branding", () => {
  it("nimmt nur Bilder als data:-URL an", () => {
    expect(isLogo("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isLogo("data:image/svg+xml;base64,PHN2Zz4=")).toBe(true);
    expect(isLogo("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
    expect(isLogo("https://example.com/logo.png")).toBe(false);
    expect(isLogo("javascript:alert(1)")).toBe(false);
    expect(isLogo(`data:image/png;base64,${"A".repeat(MAX_LOGO)}`)).toBe(false);
  });

  it("kürzt und säubert den Firmennamen", () => {
    expect(normalizeBrand({ name: "  Muster   GmbH  " }).name).toBe("Muster GmbH");
    expect(normalizeBrand({ name: "x".repeat(80) }).name).toHaveLength(40);
    expect(normalizeBrand(null)).toEqual({ name: "", logo: null });
    expect(normalizeBrand({ name: 5, logo: "data:text/plain;base64,QQ==" })).toEqual({ name: "", logo: null });
  });
});
