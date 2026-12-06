import { at, expect, openDay, openPlanner, plus, test } from "./fixtures";

test("Summen vergleichen auf gleichem Stand: Mittwoch gegen Mittwoch der Vorwoche", async ({ page }) => {
  await page.clock.setFixedTime(at("2026-12-02"));
  await openPlanner(page);
  const enter = async (date: string, n: number) => {
    await openDay(page, date);
    for (let i = 0; i < n; i++) await plus(page, "Online-Akquise").click();
  };
  await enter("2026-11-23", 4);
  await enter("2026-11-27", 10); // nach dem gleichen Stand der Vorwoche: zählt nicht
  await enter("2026-11-30", 2);
  await page.getByRole("link", { name: "Dashboard" }).click();
  const kpi = page.locator(".kpi", { hasText: "Online-Akquise" });
  await expect(kpi.locator(".vl")).toHaveText("2");
  await expect(kpi).toContainText("gegen Vorwoche");
  await expect(kpi.locator(".trend")).toHaveText("▼ 50 %");
  await expect(page.getByText("KW 49 · 30. Nov – 6. Dez · Vergleich mit der Vorwoche bis zum gleichen Wochentag")).toBeVisible();
});

test("Ohne Vorperiode steht beim Trend ein Strich", async ({ page }) => {
  await openPlanner(page);
  await plus(page, "Calls").click();
  await page.getByRole("link", { name: "Dashboard" }).click();
  const kpi = page.locator(".kpi", { hasText: "Calls" });
  await expect(kpi.locator(".vl")).toHaveText("1");
  await expect(kpi.locator(".trend")).toHaveText("–");
});

test("Tage vor dem ersten Eintrag ziehen die Woche nicht herunter", async ({ page }) => {
  await openPlanner(page);
  for (const name of ["Sport", "Morgenroutine", "Tagesabschluss & Reflexion", "Weiterbildung"]) {
    await page.getByRole("button", { name: `${name}, offen` }).click();
  }
  for (let i = 0; i < 10; i++) await plus(page, "Online-Akquise").click();
  for (let i = 0; i < 5; i++) await plus(page, "Offline-Akquise").click();
  for (let i = 0; i < 2; i++) await plus(page, "TTV").click();
  for (let i = 0; i < 3; i++) await plus(page, "Calls").click();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.locator(".kpi", { hasText: "Woche" }).first().locator(".vl")).toHaveText("100 %");
});

test("Zeitraum wechseln ändert Zahlen und Beschriftung", async ({ page }) => {
  await page.goto("/cockpit");
  await page.getByRole("button", { name: "Monat", exact: true }).click();
  await expect(page.getByText("Dezember 2026 · Vergleich mit dem Vormonat bis zum gleichen Tag")).toBeVisible();
  await page.getByRole("button", { name: "Zeitraum", exact: true }).click();
  await page.getByLabel("Von").fill("2026-11-01");
  await expect(page.getByText("1. Nov – 6. Dez · Vergleich mit gleich vielen Tagen direkt davor")).toBeVisible();
  await expect(page.getByText("1. Nov – 6. Dez", { exact: true })).toBeVisible();
});

test("Ein Tag in der Übersicht öffnet ihn in der Tagesplanung", async ({ page }) => {
  await page.goto("/cockpit");
  await page.getByLabel(/^1\. Dezember 2026:/).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/cockpit\/tag$/);
  await expect(page.getByLabel("Tag wählen")).toHaveValue("2026-12-01");
});

test("Was jetzt zählt nennt nur, was aus deinen Eingaben folgt", async ({ page }) => {
  await page.goto("/cockpit");
  const card = page.locator(".card", { hasText: "Was jetzt zählt" });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText(/NaN|undefined|Infinity/);
});
