import type { Page } from "@playwright/test";
import { asPlan, expect, openPlanner, switchPlan, test } from "./fixtures";
import { contact, seed } from "./seed";

/**
 * Tarifgrenzen und gesperrte Funktionen im simulierten Tarif. Der Testbuild
 * schaltet alles frei (Vorabversion); der Testmodus stellt FREE, PLUS oder
 * PREMIUM nach, ohne Zahlung und ohne Server.
 */

const names = (n: number) => Array.from({ length: n }, (_, i) => contact(`Kontakt ${i + 1}`, { createdAt: i + 1 }));
const locked = (page: Page, title: string, plan: string) => page.getByRole("group", { name: `${title}: in ${plan} enthalten` });

test("Downgrade: Kontakte der früheren Namensliste bleiben in jedem Tarif gespeichert und exportierbar", async ({ page }) => {
  // Mehr Kontakte, als FREE früher in der Namensliste erlaubte: Nichts wird gelöscht oder gesperrt.
  await asPlan(page, "free");
  await seed(page, "/cockpit/daten", { contacts: names(35) });
  const card = page.getByRole("region", { name: "Kontakte aus der früheren Namensliste" });
  await expect(card).toContainText("Deine 35 Kontakte bleiben trotzdem gespeichert");
  const [dl] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Kontakte als CSV" }).click()]);
  const csv = (await (await import("node:fs/promises")).readFile(await dl.path())).toString("utf8").split("\r\n").filter(Boolean);
  expect(csv).toHaveLength(36);
  // Im Tarif steht keine Kontaktgrenze mehr, weil es keine Namensliste gibt.
  await page.goto("/cockpit/tarif");
  await expect(page.getByRole("region", { name: "FREE", exact: true }).locator(".plan-l")).not.toContainText("Kontakte");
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

test("FREE: Eigene Felder in der Planung halten sich an dieselbe Grenze von 10 Aufgaben", async ({ page }) => {
  await asPlan(page, "free");
  await openPlanner(page);
  const health = page.getByRole("group", { name: "Gesundheit", exact: true });
  await health.getByRole("button", { name: "Eigenes Feld unter Gesundheit hinzufügen" }).click();
  const form = health.getByRole("form", { name: "Eigenes Feld unter Gesundheit" });
  await expect(form.locator(".own-limit")).toContainText("8 von 10");
  await form.getByRole("button", { name: "Meditation unter Gesundheit hinzufügen" }).click();
  await form.getByRole("button", { name: "Spaziergang unter Gesundheit hinzufügen" }).click();
  // Grenze erreicht: kein Eingabefeld mehr, dafür ein ruhiger Hinweis und der Weg zum Archivieren. Kein Pop-up.
  const full = health.getByRole("group", { name: "Eigenes Feld unter Gesundheit" });
  await expect(full.locator(".own-limit")).toContainText("10 von 10");
  await expect(full).toContainText("Grenze erreicht.");
  await expect(health.getByRole("textbox", { name: "Name" })).toHaveCount(0);
  await expect(health.getByRole("button", { name: "Rückgängig" })).toBeFocused();
  // Unter Entwicklung gilt dieselbe Grenze.
  await page.getByRole("button", { name: "Eigenes Feld unter Entwicklung hinzufügen" }).click();
  await expect(page.getByRole("group", { name: "Eigenes Feld unter Entwicklung" }).getByRole("button", { name: "Aufgaben verwalten" })).toBeFocused();
  // Archivieren macht Platz; danach geht es im Namensfeld weiter.
  await full.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const dlg = page.getByRole("dialog", { name: "Aufgaben verwalten" });
  await expect(dlg.locator(".tm-limit")).toContainText("10 von 10");
  await dlg.getByRole("button", { name: "Sport archivieren" }).click();
  await dlg.getByRole("button", { name: "Schließen" }).click();
  await expect(health.getByRole("form", { name: "Eigenes Feld unter Gesundheit" }).locator(".own-limit")).toContainText("9 von 10");
  await expect(health.getByRole("textbox", { name: "Name" })).toBeFocused();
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
  await expect(plus).toContainText("Umsatzentwicklung, Drill-down bis zum Tag, Kanalvergleich und eigener Zeitraum.");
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
  await expect(sim).toContainText("Rechnet dein Umsatzziel in Kontaktversuche, Termine und Abschlüsse pro Tag um.");
  await sim.getByRole("link", { name: "Mit PREMIUM freischalten" }).click();
  await expect(page).toHaveURL(/\/cockpit\/tarif\?plan=premium&f=goal\.simulator$/);

  // PREMIUM schaltet beides frei, ohne dass Eingaben verloren gingen.
  await switchPlan(page, "PREMIUM");
  await page.goto("/cockpit/ziele");
  await expect(page.getByRole("region", { name: "Zielrechner" }).getByRole("spinbutton", { name: /^Arbeitstage im Monat/ })).toHaveValue("23");
});
