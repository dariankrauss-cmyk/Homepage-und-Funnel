import { expect, test } from "./fixtures";
import { contact, seed } from "./seed";

const card = (page: import("@playwright/test").Page, title: string) => page.getByRole("region", { name: title, exact: true });
const yAxis = (page: import("@playwright/test").Page, chart: string) => page.locator(`svg[aria-label="${chart}"] text[text-anchor="end"]`);

test("Ohne Daten stehen Striche statt Nullen, und jede Fläche sagt, was fehlt", async ({ page }) => {
  await page.goto("/cockpit/auswertung");
  await expect(card(page, "Terminierungsquote")).toContainText("–");
  await expect(card(page, "Terminierungsquote")).toContainText("noch keine Datengrundlage");
  // heute ist ein Arbeitstag mit Zielen, auch wenn noch nichts erledigt ist
  await expect(card(page, "Zielerreichungsquote")).toContainText("über 1 Arbeitstag");
  await expect(page.getByText("Noch keine Aktivität", { exact: true })).toBeVisible();
  await expect(page.getByText("Noch keine Kontakte", { exact: true })).toBeVisible();
  // Die Achse zeigt jeden Wert einmal, nicht fünfmal gerundet „0, 0, 1, 1, 1“.
  await expect(yAxis(page, "Termine im Verlauf")).toHaveText(["0", "1"]);
});

test("Quoten nennen Zähler und Nenner, Kanäle und Trichter rechnen nach", async ({ page }) => {
  const won = { status: "gewonnen", maxStage: 5, potential: "mandant", firstContact: "2026-11-01", wonAt: "2026-11-21" };
  await seed(page, "/cockpit/auswertung", {
    days: {
      "2026-12-01": { counts: { online: 10, calls: 5 }, appointments: { online: 2, calls: 1 } },
      "2026-12-02": { counts: { online: 10 }, appointments: { online: 1 } },
    },
    contacts: [
      contact("A", won),
      contact("B", { status: "termin", maxStage: 3 }),
      contact("C", { status: "gespraech", maxStage: 2 }),
      contact("D", { status: "kontaktiert", maxStage: 1 }),
      contact("E", { status: "kontaktiert", maxStage: 1 }),
      contact("F", { status: "nein", maxStage: 1 }),
      contact("G"), contact("H"), contact("I"), contact("J"),
    ],
  });
  const t = card(page, "Terminierungsquote");
  await expect(t.locator(".qv")).toHaveText("16 %");
  await expect(t).toContainText("4 Termine aus 25 Kontaktversuchen");
  await t.getByText("So wird gerechnet").click();
  await expect(t).toContainText("Termine im Zeitraum geteilt durch alle Kontaktversuche im Zeitraum");

  await expect(card(page, "Rückmeldequote").locator(".qv")).toHaveText("50 %");
  await expect(card(page, "Rückmeldequote")).toContainText("3 von 6 Kontaktierten im Gespräch");
  await expect(card(page, "Abschlussquote")).toContainText("1 von 2 Kontakten mit Termin gewonnen");
  await expect(card(page, "Kontakte je Mandant").locator(".qv")).toHaveText("6");
  await expect(card(page, "Kontakte je Mandant")).toContainText("6 Kontaktierte auf 1 Mandant");
  await expect(card(page, "Kontakte je Vertriebspartner").locator(".qv")).toHaveText("–");
  await expect(card(page, "Erstkontakt bis Abschluss").locator(".qv")).toHaveText("20 Tage");

  const rows = page.getByRole("region", { name: "Akquise-Kanäle im Vergleich" }).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Calls");
  await expect(rows.nth(0)).toContainText("20 %");
  await expect(rows.nth(1)).toContainText("Online");
  await expect(rows.nth(1)).toContainText("15 %");

  const fun = page.getByRole("list", { name: "Vertriebstrichter" }).getByRole("listitem");
  await expect(fun).toHaveText([
    "Kontakte10", "Kontaktiert6 (60 %)", "Gespräche3 (50 %)", "Termine2 (67 %)", "Beratungen1 (50 %)", "Abschlüsse1 (100 %)",
  ]);
  await expect(yAxis(page, "Termine im Verlauf")).toHaveText(["0", "1", "2", "3"]);
});

test("Der Zeitraum gilt für Auswertung und Dashboard gemeinsam", async ({ page }) => {
  await page.goto("/cockpit/auswertung");
  await page.getByRole("group", { name: "Zeitraum" }).getByRole("button", { name: "Monat" }).click();
  await expect(page.getByText("Dezember 2026 · Vergleich mit dem Vormonat bis zum gleichen Tag")).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByRole("group", { name: "Zeitraum" }).getByRole("button", { name: "Monat" })).toHaveAttribute("aria-pressed", "true");
});
