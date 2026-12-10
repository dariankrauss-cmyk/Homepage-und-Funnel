import type { Page } from "@playwright/test";
import { asPlan, expect, expertView, overflowPx, smallTargets, switchPlan, test } from "./fixtures";

// Analyse und Ziele: Jede Person blendet die Bereiche aus, die sie nicht
// braucht. Das geht in jedem Tarif, bleibt nach dem Neuladen und lässt sich
// jederzeit zurückholen, an Ort und Stelle oder über die Liste am Seitenende.

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const hiddenList = (page: Page) => page.getByRole("group", { name: "Ausgeblendete Bereiche" });
const note = (page: Page) => page.getByRole("status").filter({ hasText: "ausgeblendet." });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
}

test("Analyse: Eine Kennzahl ausblenden und an Ort und Stelle zurückholen", async ({ page }) => {
  await open(page, "/cockpit/auswertung");
  const card = region(page, "Kontakte je Vertriebspartner");
  await card.getByRole("button", { name: "Kontakte je Vertriebspartner ausblenden" }).click();

  await expect(card).toHaveCount(0);
  await expect(note(page)).toContainText("„Kontakte je Vertriebspartner“ ausgeblendet.");
  // Der Fokus bleibt an der Stelle, auf dem Weg zurück, statt an den Seitenanfang zu springen.
  const undo = page.getByRole("button", { name: "Wieder einblenden: Kontakte je Vertriebspartner" });
  await expect(undo).toBeFocused();
  await expect(hiddenList(page).getByRole("button", { name: "Kontakte je Vertriebspartner einblenden" })).toBeVisible();
  await expect(region(page, "Kontakte je Mandant")).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Kontakte je Vertriebspartner ausblenden" })).toBeFocused();
  await expect(note(page)).toHaveCount(0);
  await expect(hiddenList(page)).toHaveCount(0);
});

test("Ausgeblendet bleibt nach dem Neuladen; „Alle einblenden“ holt alles zurück", async ({ page }) => {
  await open(page, "/cockpit/auswertung");
  await page.getByRole("button", { name: "Verlauf ausblenden", exact: true }).click();
  await page.getByRole("button", { name: "Leistungskette ausblenden", exact: true }).click();
  await expect(region(page, "Verlauf")).toHaveCount(0);
  // Nur der zuletzt ausgeblendete Bereich hinterlässt eine Meldung.
  await expect(note(page)).toHaveCount(1);
  await expect(note(page)).toContainText("„Leistungskette“ ausgeblendet.");

  await page.reload();
  await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
  await expect(region(page, "Verlauf")).toHaveCount(0);
  await expect(region(page, "Leistungskette")).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
  const list = hiddenList(page);
  await expect(list.getByRole("button")).toHaveText([/Leistungskette/, /Verlauf/, "Alle einblenden"]);

  await list.getByRole("button", { name: "Alle einblenden" }).click();
  await expect(region(page, "Leistungskette")).toBeVisible();
  await expect(region(page, "Verlauf")).toBeVisible();
  await expect(list).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Leistungskette ausblenden", exact: true })).toBeFocused();
  await page.reload();
  await expect(region(page, "Verlauf")).toBeVisible();
});

test("Expertenbereiche stehen nur in der Expertenansicht in der Liste", async ({ page }) => {
  await expertView(page);
  await open(page, "/cockpit/auswertung");
  await page.getByRole("button", { name: "Drill-down ausblenden" }).click();
  await expect(region(page, "Drill-down")).toHaveCount(0);
  await expect(hiddenList(page).getByRole("button", { name: "Drill-down einblenden" })).toBeVisible();

  // Kompakt gibt es den Drill-down ohnehin nicht, also auch keinen Hinweis auf ihn.
  const view = page.getByRole("switch", { name: "Expertenansicht" });
  await view.click();
  await expect(view).toHaveAttribute("aria-checked", "false");
  await expect(hiddenList(page)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);

  // Zurück in der Expertenansicht bleibt er ausgeblendet, bis man ihn holt.
  await view.click();
  await expect(view).toHaveAttribute("aria-checked", "true");
  await expect(region(page, "Drill-down")).toHaveCount(0);
  await hiddenList(page).getByRole("button", { name: "Drill-down einblenden" }).click();
  await expect(region(page, "Drill-down")).toBeVisible();
});

test("Ziele: Der ausgeblendete Zielrechner kommt über den Schnellzugriff und per Link zurück", async ({ page }) => {
  await open(page, "/cockpit/ziele");
  const sim = region(page, "Zielrechner");
  await sim.getByRole("button", { name: "Zielrechner ausblenden" }).click();
  await page.reload();
  await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
  await expect(sim).toHaveCount(0);
  await expect(hiddenList(page).getByRole("button", { name: "Zielrechner einblenden" })).toBeVisible();
  // Die Zielvorgaben bleiben fest: Ohne sie rechnet nichts auf der Seite.
  await expect(region(page, "Zielvorgaben").getByRole("button", { name: /ausblenden/ })).toHaveCount(0);

  // Wer den Rechner ausdrücklich öffnet, bekommt ihn, auch auf derselben Seite.
  const palette = page.getByRole("dialog", { name: "Befehlspalette" });
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible({ timeout: 1000 });
  }).toPass();
  await palette.getByRole("combobox", { name: "Suchen oder Befehl eingeben" }).fill("zielrechner");
  await palette.getByRole("option", { name: /Zielrechner öffnen/ }).click();
  await expect(page).toHaveURL(/\/cockpit\/ziele#zielrechner$/);
  await expect(sim).toBeInViewport();
  await expect(hiddenList(page)).toHaveCount(0);

  // Ein Link von außen wirkt genauso.
  await sim.getByRole("button", { name: "Zielrechner ausblenden" }).click();
  await open(page, "/cockpit");
  await open(page, "/cockpit/ziele#zielrechner");
  await expect(sim).toBeInViewport();
});

test("FREE: Auch die Vorschau eines gesperrten Bereichs lässt sich ausblenden", async ({ page }) => {
  await asPlan(page, "free");
  await open(page, "/cockpit/ziele");
  const forecast = region(page, "Prognose");
  await expect(forecast.getByRole("group", { name: "Prognose: in PREMIUM enthalten" })).toBeVisible();
  await forecast.getByRole("button", { name: "Prognose ausblenden" }).click();
  await expect(forecast).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Prognose: in PREMIUM enthalten" })).toHaveCount(0);
  await expect(hiddenList(page).getByRole("button", { name: "Prognose einblenden" })).toBeVisible();
});

test("Gesperrte Gruppen: Was darin ausgeblendet ist, bleibt gespeichert und steht erst mit dem Tarif in der Liste", async ({ page }) => {
  await asPlan(page, "free");
  await page.addInitScript(() => {
    if (!localStorage.getItem("cockpit-prefs")) {
      localStorage.setItem("cockpit-prefs", JSON.stringify({ hiddenSections: ["analyse.verlauf", "analyse.profil", "analyse.umsatz"] }));
    }
  });
  await open(page, "/cockpit/auswertung");
  // Die Umsatzentwicklung gehört zur erweiterten Analyse, die FREE nicht zeigt:
  // Einblenden brächte hier nichts, also steht sie nicht in der Liste.
  const list = hiddenList(page);
  await expect(list.getByRole("button")).toHaveText([/Verlauf/, /Leistungsprofil/, "Alle einblenden"]);
  await list.getByRole("button", { name: "Alle einblenden" }).click();
  await expect(region(page, "Verlauf")).toBeVisible();
  await expect(region(page, "Leistungsprofil")).toBeVisible();
  await expect(list).toHaveCount(0);

  // Mit PLUS steht die Gruppe da, die Umsatzentwicklung bleibt so, wie sie gewählt war.
  await switchPlan(page, "PLUS");
  await open(page, "/cockpit/auswertung");
  await expect(region(page, "Umsatzentwicklung")).toHaveCount(0);
  await expect(list.getByRole("button")).toHaveText([/Umsatzentwicklung/]);
  await list.getByRole("button", { name: "Umsatzentwicklung einblenden" }).click();
  await expect(region(page, "Umsatzentwicklung")).toBeVisible();
});

test("Handy: Mit ausgeblendeten Bereichen passt alles auf 390 px und bleibt mit dem Daumen bedienbar", async ({ page, isMobile }) => {
  test.skip(!isMobile, "nur auf dem Handy");
  await open(page, "/cockpit/auswertung");
  await page.getByRole("button", { name: "Rückmeldequote ausblenden" }).click();
  await page.getByRole("button", { name: "Verlauf ausblenden", exact: true }).click();
  await expect(hiddenList(page).getByRole("button")).toHaveCount(3);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);

  await open(page, "/cockpit/ziele");
  await page.getByRole("button", { name: "Prognose ausblenden" }).click();
  await expect(note(page)).toBeVisible();
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
});
