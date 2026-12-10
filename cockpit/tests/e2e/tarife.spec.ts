import type { Page } from "@playwright/test";
import { asPlan, expect, expertView, openPlanner, switchPlan, test } from "./fixtures";
import { contact, seed } from "./seed";

/**
 * Tarifgrenzen und gesperrte Funktionen im simulierten Tarif. Der Testbuild
 * schaltet alles frei (Vorabversion); der Testmodus stellt FREE, PLUS oder
 * PREMIUM nach, ohne Zahlung und ohne Server.
 */

const names = (n: number) => Array.from({ length: n }, (_, i) => contact(`Kontakt ${i + 1}`, { createdAt: i + 1 }));
const rows = (page: Page) => page.locator("table.npl tbody tr");
const locked = (page: Page, title: string, plan: string) => page.getByRole("group", { name: `${title}: in ${plan} enthalten` });

test("FREE: Die Namensliste nimmt 30 Kontakte; mit PLUS geht es weiter", async ({ page }) => {
  // Expertenansicht: alle Zeilen auf einer Seite (kompakt sind es 25 je Seite).
  await expertView(page);
  await asPlan(page, "free");
  await seed(page, "/cockpit/npl", { contacts: names(30) });
  const meter = page.locator(".npl-limit");
  await expect(meter).toContainText("30 von 30");
  await expect(meter).toContainText("Grenze erreicht. Bestehende Kontakte bleiben, für weitere brauchst du PLUS.");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Hinzufügen" })).toBeDisabled();
  // Bestehendes bleibt voll nutzbar.
  await page.locator("table.npl").getByRole("button", { name: "Kontakt 3", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Kontakt 3" });
  await dlg.getByRole("button", { name: "Heute kontaktiert" }).click();
  await expect(dlg.getByLabel("Status", { exact: true })).toHaveValue("kontaktiert");
  await page.keyboard.press("Escape");

  await switchPlan(page, "PLUS");
  await page.getByRole("link", { name: "NPL" }).click();
  await expect(page.locator(".npl-limit")).toContainText("30 von 500");
  await expect(page.locator(".npl-limit")).toContainText("Noch 470 frei in deinem Tarif.");
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("Kontakt 31");
  await name.press("Enter");
  await expect(rows(page)).toHaveCount(31);
});

test("Downgrade: Über der Grenze bleibt alles da, nur Neuanlagen ruhen", async ({ page }) => {
  await expertView(page);
  await asPlan(page, "free");
  await seed(page, "/cockpit/npl", { contacts: names(35) });
  await expect(rows(page)).toHaveCount(35);
  await expect(page.locator(".npl-limit")).toContainText("35 von 30");
  await expect(page.locator(".npl-limit")).toContainText("Du hast mehr Kontakte als dein Tarif erlaubt. Alles bleibt erhalten und nutzbar");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toBeDisabled();
  // Import und Kanban gehören zu PLUS: ruhiger Weg zur Tarifseite statt Pop-up.
  await expect(page.getByRole("link", { name: /Importieren/ })).toHaveAttribute("href", "/cockpit/tarif?plan=plus&f=crm.import");
  await page.getByRole("button", { name: /Kanban/ }).click();
  const kanban = locked(page, "Kanban-Ansicht", "PLUS");
  await expect(kanban).toContainText("Beispielansicht");
  await expect(kanban.getByRole("link", { name: "Mit PLUS freischalten" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus&f=crm.kanban");
});

test("FREE: Tagesplanung erlaubt 10 aktive Aufgaben; Archivieren macht Platz", async ({ page }) => {
  await asPlan(page, "free");
  await openPlanner(page);
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const dlg = page.getByRole("dialog", { name: "Aufgaben verwalten" });
  const add = dlg.getByRole("button", { name: "+ Neue Aufgabe" });
  await expect(dlg.locator(".tm-limit")).toContainText("8 von 10");
  await add.click();
  await add.click();
  await expect(dlg.locator(".tm-limit")).toContainText("10 von 10");
  await expect(add).toBeDisabled();
  await dlg.getByRole("button", { name: "Sport archivieren" }).click();
  await expect(dlg.locator(".tm-limit")).toContainText("9 von 10");
  await expect(add).toBeEnabled();
});

test("FREE: Die Analyse bleibt nutzbar; mehr gibt es als ruhiger Hinweis", async ({ page }) => {
  await asPlan(page, "free");
  await seed(page, "/cockpit/auswertung", {
    days: { "2026-12-01": { counts: { online: 10 }, appointments: { online: 2 } } },
  });
  await expect(page.getByRole("region", { name: "Terminierungsquote", exact: true }).locator(".qv")).toHaveText("20 %");
  // Verlauf, Soll und Ist und Leistungsprofil gehören zur Gratisversion.
  for (const name of ["Verlauf", "Soll und Ist", "Leistungsprofil"]) {
    await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "Drill-down" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Umsatzentwicklung" })).toHaveCount(0);
  const plus = locked(page, "Erweiterte Analyse", "PLUS");
  await expect(plus).toContainText("Umsatzentwicklung, Drill-down bis zum Tag, Kanalvergleich, Trichter und eigener Zeitraum.");
  await expect(plus.getByRole("link", { name: "Mit PLUS freischalten" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus&f=analytics.advanced");
  await expect(locked(page, "Premium-Analyse", "PREMIUM")).toBeVisible();

  // Eigener Zeitraum ist PLUS; die festen Zeiträume bleiben.
  const span = page.getByRole("group", { name: "Zeitraum" });
  await expect(span.getByRole("link", { name: "Zeitraum: eigener Zeitraum, in PLUS enthalten" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus&f=analytics.advanced");
  await span.getByRole("button", { name: "Jahr" }).click();
  // 30 Tage Verlauf: ab 7. November. Älteres bleibt gespeichert.
  await expect(page.getByText("Dein Tarif zeigt Daten ab 7. Nov. Älteres bleibt gespeichert.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Mehr Verlauf" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus");
});

test("PLUS: Prognose und Zielrechner zeigen, dass sie zu PREMIUM gehören", async ({ page }) => {
  await asPlan(page, "plus");
  await page.goto("/cockpit/ziele");
  await expect(locked(page, "Prognose", "PREMIUM")).toContainText("Beispielansicht");
  const sim = locked(page, "Zielrechner", "PREMIUM");
  await expect(sim).toContainText("Rechnet dein Umsatzziel in Kontakte, Gespräche und Termine pro Tag um.");
  await sim.getByRole("link", { name: "Mit PREMIUM freischalten" }).click();
  await expect(page).toHaveURL(/\/cockpit\/tarif\?plan=premium&f=goal\.simulator$/);

  // PREMIUM schaltet beides frei, ohne dass Eingaben verloren gingen.
  await switchPlan(page, "PREMIUM");
  await page.goto("/cockpit/ziele");
  await expect(page.getByRole("region", { name: "Zielrechner" }).getByRole("spinbutton", { name: /^Arbeitstage im Monat/ })).toHaveValue("23");
});
