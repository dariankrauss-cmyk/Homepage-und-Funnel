import { at, counter, expect, openDay, openPlanner, plus, ring, test, TODAY, visible } from "./fixtures";

test.beforeEach(async ({ page }) => openPlanner(page));

test("Fehler 2: zwölf schnelle Tipper kommen alle an", async ({ page }) => {
  for (let i = 0; i < 12; i++) await plus(page, "Offline-Akquise").click({ delay: 0 });
  await expect(counter(page, "Offline-Akquise")).toHaveText(/^12\s*\/\s*5$/);
});

test("Eingaben überstehen das Neuladen, auch ohne das Feld zu verlassen", async ({ page }) => {
  for (let i = 0; i < 3; i++) await plus(page, "Online-Akquise").click();
  await page.getByRole("button", { name: "Sport, offen" }).click();
  await page.getByRole("button", { name: "Termin Calls hinzufügen" }).click();
  const umsatz = page.getByRole("spinbutton", { name: "Umsatz (€)" });
  await umsatz.fill("1200");
  await page.getByRole("textbox", { name: "Tagesnotiz" }).fill("Rückruf am Montag");
  // sofort neu laden: weder die Notiz noch der Umsatz dürfen verloren gehen
  await page.reload();
  await expect(counter(page, "Online-Akquise")).toHaveText(/^3\s*\/\s*10$/);
  await expect(page.getByRole("button", { name: "Sport, erledigt" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Termine Calls")).toHaveText("1");
  await expect(page.getByRole("spinbutton", { name: "Umsatz (€)" })).toHaveValue("1200");
  await expect(page.getByRole("textbox", { name: "Tagesnotiz" })).toHaveValue("Rückruf am Montag");
});

test("Fehler 1 und 2: Ein Feld, in dem du gerade schreibst, überschreibt kein anderer Tab", async ({ page, context }) => {
  const umsatz = page.getByRole("spinbutton", { name: "Umsatz (€)" });
  await umsatz.click();
  await umsatz.pressSequentially("45");
  const other = await context.newPage();
  await other.clock.setFixedTime(at(TODAY));
  await openPlanner(other);
  await plus(other, "Calls").click();
  // der erste Tab sieht die fremde Änderung, behält aber Fokus und Entwurf
  await expect(counter(page, "Calls")).toHaveText(/^1\s*\//);
  await expect(umsatz).toBeFocused();
  await expect(umsatz).toHaveValue("45");
  await umsatz.press("Enter");
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "Umsatz (€)" })).toHaveValue("45");
  await expect(counter(page, "Calls")).toHaveText(/^1\s*\//);
  await other.close();
});

test("Fehler 3: Scheitert das Speichern, bleibt alles bedienbar und nichts geht verloren", async ({ page }) => {
  await page.evaluate(() => {
    const w = window as unknown as { full: boolean };
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (w.full) throw new DOMException("Speicher voll", "QuotaExceededError");
      return orig.call(this, k, v);
    };
    w.full = true;
  });
  for (let i = 0; i < 3; i++) await plus(page, "TTV").click();
  await expect(counter(page, "TTV")).toHaveText(/^3\s*\//);
  await expect(visible(page, "Nicht gespeichert")).toBeVisible();
  await expect(plus(page, "TTV")).toBeEnabled();
  await page.evaluate(() => {
    (window as unknown as { full: boolean }).full = false;
  });
  await plus(page, "TTV").click();
  // Die Warnung verschwindet; am Handy steht der Normalfall unter „Mehr“, am Rechner in der Seitenleiste.
  await expect(visible(page, "Nicht gespeichert")).toHaveCount(0);
  if (page.viewportSize()!.width > 900) await expect(visible(page, "Nur dieses Gerät")).toBeVisible();
  await page.reload();
  await expect(counter(page, "TTV")).toHaveText(/^4\s*\//);
});

test("Fehler 5: Ein neues Tagessoll verändert vergangene Tage nicht", async ({ page }) => {
  await page.getByRole("button", { name: "‹ Vortag" }).click();
  for (let i = 0; i < 3; i++) await plus(page, "Online-Akquise").click();
  const before = await ring(page).getAttribute("aria-label");
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const soll = page.getByRole("spinbutton", { name: "Tagessoll für Online-Akquise" });
  await soll.fill("3");
  await soll.press("Tab");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(counter(page, "Online-Akquise")).toHaveText(/^3\s*\/\s*10$/);
  await expect(ring(page)).toHaveAttribute("aria-label", before!);
  await page.getByRole("button", { name: "Heute" }).click();
  await expect(counter(page, "Online-Akquise")).toHaveText(/^0\s*\/\s*3$/);
});

test("Fehler 6: Ohne Ziele steht ein Strich statt 0 %", async ({ page }) => {
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const dialog = page.getByRole("dialog");
  const archive = dialog.getByRole("button", { name: / archivieren$/ });
  for (let guard = 0; (await archive.count()) && guard < 20; guard++) await archive.first().click();
  await dialog.getByRole("button", { name: "Schließen" }).click();
  await expect(ring(page)).toHaveAttribute("aria-label", "keine Daten");
  await expect(page.getByText("Keine Ziele an diesem Tag")).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).click();
  // Kompaktansicht: das Lagebild-Widget und seine Details; Expertenansicht: die Kennzahl-Kachel.
  const glance = page.getByRole("region", { name: "Lagebild", exact: true });
  await expect(glance.locator(".gl-ring b")).toHaveText("–");
  await expect(glance.locator(".gl-c")).toHaveText("keine Ziele heute");
  await page.getByRole("button", { name: "Lagebild öffnen" }).click();
  const stand = page.getByRole("dialog", { name: "Lagebild" }).getByRole("region", { name: "Stand" });
  await expect(stand.locator(".lv")).toHaveText("–");
  await expect(stand).toContainText("keine Ziele für heute");
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: "Expertenansicht" }).click();
  const hero = page.locator(".kpi.hero");
  await expect(hero.locator(".vl")).toHaveText("–");
  await expect(hero).toContainText("Keine Ziele für heute");
});

test("Ein Ruhetag zählt nicht und zeigt einen Strich", async ({ page }) => {
  await page.getByLabel("Ruhetag").check();
  await expect(ring(page)).toHaveAttribute("aria-label", "keine Daten");
  await page.getByRole("link", { name: "Dashboard" }).click();
  const glance = page.getByRole("region", { name: "Lagebild", exact: true });
  await expect(glance.locator(".gl-ring b")).toHaveText("–");
  await expect(glance.locator(".gl-c")).toHaveText("Ruhetag");
  await page.getByRole("button", { name: "Lagebild öffnen" }).click();
  const stand = page.getByRole("dialog", { name: "Lagebild" }).getByRole("region", { name: "Stand" });
  await expect(stand.locator(".lv")).toHaveText("Ruhetag");
  await expect(stand).toContainText("zählt nicht in die Quote");
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: "Expertenansicht" }).click();
  await expect(page.locator(".kpi.hero .vl")).toHaveText("–");
});

test("Termine werden je Kanal gezählt", async ({ page }) => {
  await page.getByRole("button", { name: "Termin Online hinzufügen" }).click();
  await page.getByRole("button", { name: "Termin Online hinzufügen" }).click();
  await page.getByRole("button", { name: "Termin TTV hinzufügen" }).click();
  await page.getByRole("button", { name: "Termin Online abziehen" }).click();
  await expect(page.getByLabel("Termine Online")).toHaveText("1");
  await expect(page.getByLabel("Termine TTV")).toHaveText("1");
  await expect(page.getByText(/Termine gesamt:\s*2/)).toBeVisible();
});

test("Ein anderer Tag lässt sich direkt wählen", async ({ page }) => {
  await openDay(page, "2026-11-23");
  await expect(page.getByText(/23\. November 2026/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Heute" })).toBeEnabled();
});
