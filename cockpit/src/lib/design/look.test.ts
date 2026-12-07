import { describe, expect, it } from "vitest";
import { LOOK_SCRIPT, lookCss } from "./look";
import { DEFAULT_LOOK, normalizeLook } from "./themes";

/** Führt das Kopfzeilen-Skript gegen einen nachgebauten Browser aus. */
function runHead(store: Record<string, string>) {
  const attrs: Record<string, string> = {};
  const appended: { id: string; textContent: string }[] = [];
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
    createElement: () => ({ id: "", textContent: "" }),
    head: { appendChild: (el: { id: string; textContent: string }) => appended.push(el) },
  };
  const localStorage = { getItem: (k: string) => store[k] ?? null };
  new Function("document", "localStorage", LOOK_SCRIPT)(document, localStorage);
  return { attrs, appended };
}

describe("Darstellung vor dem ersten Zeichnen", () => {
  it("setzt Modus, Dichte und Farben aus dem Speicher", () => {
    const look = normalizeLook({ ...DEFAULT_LOOK, palette: "royal", mode: "dark", density: "compact" });
    const css = lookCss(look);
    const { attrs, appended } = runHead({ "cockpit-look": JSON.stringify({ ...look, v: 1, css }) });
    expect(attrs["data-theme"]).toBe("dark");
    expect(attrs["data-density"]).toBe("compact");
    expect(appended).toHaveLength(1);
    expect(appended[0].id).toBe("look-vars");
    expect(appended[0].textContent).toBe(css);
  });

  it("lässt bei System den Modus offen", () => {
    const css = lookCss(DEFAULT_LOOK);
    const { attrs } = runHead({ "cockpit-look": JSON.stringify({ ...DEFAULT_LOOK, v: 1, css }) });
    expect(attrs["data-theme"]).toBeUndefined();
  });

  it("übernimmt die frühere Hell/Dunkel-Wahl", () => {
    expect(runHead({ "cockpit-theme": "dark" }).attrs["data-theme"]).toBe("dark");
    expect(runHead({ "cockpit-theme": "blau" }).attrs["data-theme"]).toBeUndefined();
  });

  it("ignoriert fremde oder kaputte Inhalte", () => {
    for (const css of ["</style><script>alert(1)</script>", "a{background:url(https://x.example/t.png)}", "@import 'x.css';", "a{b:c\\65}"]) {
      const { appended } = runHead({ "cockpit-look": JSON.stringify({ mode: "evil", density: "x", css }) });
      expect(appended, css).toHaveLength(0);
    }
    const broken = runHead({ "cockpit-look": "{kaputt" });
    expect(broken.appended).toHaveLength(0);
    expect(broken.attrs).toEqual({});
  });

  it("schreibt Schriftgröße und Dichte als Faktoren und beide Modi", () => {
    const css = lookCss(normalizeLook({ scale: 1.1, density: "airy" }));
    expect(css).toContain("--fs:1.1");
    expect(css).toContain("--d:1.3");
    expect(css).toContain(":root:root:root[data-theme=dark]{");
    expect(css).toContain("@media (prefers-color-scheme: dark){:root:root:root:not([data-theme=light]){");
    expect(css).not.toMatch(/[<>\\]|url\(|@import/);
  });
});
