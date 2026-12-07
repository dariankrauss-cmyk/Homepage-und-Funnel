import { at, expect, test } from "./fixtures";
import { seed } from "./seed";

const progress = (page: import("@playwright/test").Page, box: string, row: string) =>
  page.locator(".grid.g3 > div", { has: page.getByText(box, { exact: true }) }).locator("div", { has: page.getByText(row, { exact: true }) }).last();

test("Ziele setzen: der Fortschritt rechnet dagegen, die Woche hat kein Ziel", async ({ page }) => {
  await seed(page, "/cockpit/ziele", {
    days: { "2026-12-02": { counts: {}, appointments: { online: 3, calls: 1 }, revenue: 2500 } },
  });
  const termine = page.getByRole("spinbutton", { name: "Monatsziel Termine" });
  await termine.fill("10");
  await termine.press("Enter");
  const umsatz = page.getByRole("spinbutton", { name: "Jahresziel Umsatz (€)" });
  await umsatz.fill("120000");
  await umsatz.press("Enter");
  await expect(progress(page, "Dezember 2026", "Termine")).toContainText("4 / 10");
  await expect(progress(page, "Jahr 2026", "Umsatz")).toContainText("2.500 € / 120.000 €");
  await expect(progress(page, "Diese Woche", "Termine")).toContainText("4 / kein Ziel");
  // seit dem ersten Eintrag am Mittwoch ist kein Tagesziel erledigt
  await expect(progress(page, "Diese Woche", "Tagesziele erreicht")).toContainText("0 % / 100 %");
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Termine" })).toHaveValue("10");
  await expect(page.getByRole("spinbutton", { name: "Jahresziel Umsatz (€)" })).toHaveValue("120000");
});

test("Reflexion bleibt gespeichert und steht nächste Woche unter Frühere Rückblicke", async ({ page }) => {
  await page.goto("/cockpit/ziele");
  const week = page.getByRole("textbox", { name: "Reflexion Woche KW 49" });
  await week.fill("Mehr Calls am Vormittag.");
  await page.getByRole("textbox", { name: "Reflexion Dezember 2026" }).fill("Ziel: zwei neue Partner.");
  await page.getByRole("textbox", { name: "Reflexion Dezember 2026" }).blur();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Reflexion Woche KW 49" })).toHaveValue("Mehr Calls am Vormittag.");

  await page.clock.setFixedTime(at("2026-12-08"));
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Reflexion Woche KW 50" })).toHaveValue("");
  const past = page.getByRole("region", { name: "Frühere Rückblicke" });
  await past.getByText("KW 49 · 2026").click();
  await expect(past.getByRole("textbox", { name: "Reflexion KW 49 · 2026" })).toHaveValue("Mehr Calls am Vormittag.");
  // der laufende Monat steht oben, nicht unter den früheren
  await expect(past.getByText("Dezember 2026")).toHaveCount(0);
});

test("Tagesnotizen der letzten 30 Tage stehen da und öffnen den Tag", async ({ page }) => {
  await seed(page, "/cockpit/ziele", {
    days: {
      "2026-12-03": { counts: {}, note: "Rückruf bei Erika" },
      "2026-11-20": { counts: {}, note: "Seminar gebucht" },
      "2026-10-01": { counts: {}, note: "zu alt für die Liste" },
    },
  });
  const notes = page.getByRole("region", { name: "Tagesnotizen" }).locator("li");
  await expect(notes).toHaveCount(2);
  await expect(notes.nth(0)).toContainText("Do, 3. Dezember 2026");
  await expect(notes.nth(0)).toContainText("Rückruf bei Erika");
  await expect(notes.nth(1)).toContainText("Seminar gebucht");
  await notes.nth(0).getByRole("button", { name: "3. Dezember 2026 in der Tagesplanung öffnen" }).click();
  await expect(page).toHaveURL(/\/cockpit\/tag$/);
  await expect(page.getByLabel("Tag wählen")).toHaveValue("2026-12-03");
  await expect(page.getByRole("textbox", { name: "Tagesnotiz" })).toHaveValue("Rückruf bei Erika");
});

test("Monatstabelle markiert den laufenden Monat und summiert das Jahr", async ({ page }) => {
  await seed(page, "/cockpit/ziele", {
    days: {
      "2026-03-10": { counts: { online: 4 }, appointments: { online: 1 } },
      "2026-12-01": { counts: { calls: 6 }, appointments: { calls: 2 }, clients: 1 },
    },
  });
  const table = page.getByRole("region", { name: "Monate 2026" });
  await expect(table.locator("tr[aria-current=date]")).toContainText("Dezember");
  await expect(table.locator("tr", { hasText: "März" })).toContainText("4");
  // Vor dem ersten Eintrag gibt es keine Datengrundlage: Striche statt Nullen.
  await expect(table.locator("tr", { hasText: "Februar" }).locator("td.num")).toHaveText(["–", "–", "–", "–", "–", "–"]);
  // Ab dem ersten Eintrag zählt auch ein Monat ohne Aktivität, mit echten Nullen.
  await expect(table.locator("tr", { hasText: "April" }).locator("td.num").nth(1)).toHaveText("0");
  await expect(table.locator("tr", { hasText: "April" }).locator("td.num").nth(5)).toHaveText("0 €");
  await expect(table.locator("tr", { hasText: "Mai" }).locator("td.num").nth(0)).not.toHaveText("–");
  const sum = table.locator("tr.sum");
  await expect(sum.locator("td").nth(2)).toHaveText("10");
  await expect(sum.locator("td").nth(3)).toHaveText("3");
  await expect(sum.locator("td").nth(4)).toHaveText("1");
});
