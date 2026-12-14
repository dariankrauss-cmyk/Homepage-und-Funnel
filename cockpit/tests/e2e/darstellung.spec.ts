import { expect, expertView, openPlanner, test } from "./fixtures";
import { seed } from "./seed";

test("Hell und dunkel lassen sich umschalten und bleiben nach dem Neuladen", async ({ page, isMobile }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/cockpit");
  // Am Handy steht der Umschalter unter „Mehr“, damit die Kopfzeile Platz für den Seitentitel hat.
  if (isMobile) await page.getByRole("button", { name: "Mehr", exact: true }).click();
  const toggle = isMobile
    ? page.getByRole("button", { name: "Hell oder dunkel umschalten" })
    : page.getByRole("button", { name: "Hell / dunkel" });
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await bg();
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await bg()).not.toBe(light);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("Tastatur: Fokus ist sichtbar und Zähler lassen sich bedienen", async ({ page, isMobile }) => {
  test.skip(isMobile, "Tastatur nur am Rechner");
  await openPlanner(page);
  const plusBtn = page.locator('.plus[aria-label="Calls hochzählen"]');
  await plusBtn.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(plusBtn).toBeFocused();
  const outline = await plusBtn.evaluate((el) => getComputedStyle(el).outlineStyle + " " + getComputedStyle(el).outlineWidth);
  expect(outline).not.toMatch(/^none|\s0px$/);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(page.locator(".trow", { hasText: "Calls" }).locator(".tcnt")).toHaveText(/^2\s*\//);
});

test("Der Dialog Aufgaben verwalten schließt mit Escape", async ({ page }) => {
  await openPlanner(page);
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Diagramm-Beschriftungen sind am Handy wie am Rechner gut lesbar", async ({ page }) => {
  await expertView(page);
  await seed(page, "/cockpit", {
    days: {
      "2026-12-01": { counts: { online: 10, calls: 4 }, appointments: { online: 2 } },
      "2026-12-03": { counts: { online: 6, calls: 6 }, appointments: { calls: 1 }, revenue: 1800 },
      "2026-12-05": { counts: { online: 12 } },
    },
  });
  // Auf dem Dashboard stehen die Diagramme in den Details der Widgets.
  const charts: Record<string, [string | null, string][]> = {
    "/cockpit": [["Performance-Entwicklung", "Performance-Entwicklung"], ["Soll-Ist im Zeitraum", "Soll-Ist-Vergleich"], ["Leistungsbereiche", "Leistungsbereiche im Vergleich"]],
    "/cockpit/auswertung": [[null, "Termine im Verlauf"], [null, "Soll-Ist-Vergleich"], [null, "Leistungsprofil im Vergleich"], [null, "Umsatz je Monat"]],
  };
  for (const [path, list] of Object.entries(charts)) {
    await page.goto(path);
    for (const [widget, label] of list) {
      if (widget) {
        if (await page.locator("dialog[open]").count()) await page.keyboard.press("Escape");
        await page.getByRole("button", { name: `${widget} öffnen` }).click();
      }
      const svg = (widget ? page.getByRole("dialog", { name: widget }) : page).locator(`svg[aria-label="${label}"]`);
      await expect(svg).toBeVisible();
      // Schriftgröße auf dem Bildschirm: Angabe im Diagramm mal Maßstab der Fläche.
      const sizes = await svg.locator("text").evaluateAll((ts) =>
        ts.map((t) => (t as SVGTextElement).getScreenCTM()!.a * Number(t.getAttribute("font-size"))),
      );
      expect(sizes.length, label).toBeGreaterThan(0);
      expect(Math.min(...sizes), `${label}: kleinste Schrift`).toBeGreaterThanOrEqual(11);
      expect(Math.max(...sizes), `${label}: größte Schrift`).toBeLessThanOrEqual(13);
    }
  }
});
