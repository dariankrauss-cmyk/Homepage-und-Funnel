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
  await expect(card(page, "Akquise-Kanäle im Vergleich")).toContainText("Noch keine Aktivität");
  await expect(card(page, "Vertriebstrichter")).toContainText("Noch keine Kontakte");
  await expect(card(page, "Konversion über alle Stufen")).toContainText("Noch keine Kontakte");
  await expect(card(page, "Kanal-Erfolg")).toContainText("Noch keine Aktivität");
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

test("Drill-down: vom Monat über die Woche bis zum einzelnen Tag", async ({ page }) => {
  await seed(page, "/cockpit/auswertung", {
    days: {
      "2026-12-01": { counts: { online: 10, calls: 5 }, appointments: { online: 2, calls: 1 } },
      "2026-12-02": { counts: { online: 10 }, appointments: { online: 1 }, revenue: 1200 },
      "2026-12-04": { counts: {}, rest: true },
    },
  });
  await page.getByRole("group", { name: "Zeitraum" }).getByRole("button", { name: "Monat" }).click();
  const dd = card(page, "Drill-down");
  await expect(dd).toContainText("Summe 25 · je Kalenderwoche");
  const week = dd.getByRole("button", { name: /^KW 49 · ab 1\. Dez/ });
  await expect(week).toHaveAttribute("aria-expanded", "false");
  await expect(week).toContainText("25");
  await week.click();
  await expect(week).toHaveAttribute("aria-expanded", "true");
  const panel = dd.locator(".drill-d");
  await expect(panel.locator("li")).toHaveText([
    "1. Dezember 2026: 15 (Online 10, Calls 5) Tag öffnen",
    "2. Dezember 2026: 10 (Online 10) Tag öffnen",
  ]);
  await expect(panel).toContainText("4 weitere Tage ohne Eintrag, davon 1 Ruhetag.");

  await dd.getByRole("group", { name: "Kennzahl" }).getByRole("button", { name: "Umsatz" }).click();
  await expect(dd).toContainText("Summe 1.200 € · je Kalenderwoche");
  await expect(panel.locator("li")).toHaveText(["2. Dezember 2026: 1.200 € Tag öffnen"]);
  await panel.getByRole("button", { name: "Tag öffnen" }).click();
  await expect(page).toHaveURL(/\/cockpit\/tag$/);
  await expect(page.getByLabel("Tag wählen")).toHaveValue("2026-12-02");
});

test("Premium: Konversion nennt den Engpass, Kanal-Erfolg rechnet je 100 Versuche", async ({ page }) => {
  await seed(page, "/cockpit/auswertung", {
    days: {
      "2026-12-01": { counts: { online: 10, calls: 5 }, appointments: { online: 2, calls: 1 } },
      "2026-12-02": { counts: { online: 10 }, appointments: { online: 1 } },
    },
    contacts: [
      contact("A", { status: "gewonnen", maxStage: 5 }), contact("B", { status: "termin", maxStage: 3 }),
      contact("C", { status: "gespraech", maxStage: 2 }), contact("D", { status: "kontaktiert", maxStage: 1 }),
      contact("E", { status: "kontaktiert", maxStage: 1 }), contact("F", { status: "nein", maxStage: 1 }),
      contact("G"), contact("H"), contact("I"), contact("J"),
    ],
  });
  const conv = card(page, "Konversion über alle Stufen");
  const steps = conv.getByRole("list", { name: "Konversion über alle Stufen" }).getByRole("listitem");
  await expect(steps.nth(1)).toContainText("60 % von Kontakte · 60 % vom Start · 4 nicht weiter");
  await expect(steps.nth(2)).toContainText("Engpass");
  await expect(conv).toContainText("Engpass: Kontaktiert → Gespräche. Hier kommen anteilig die wenigsten weiter (50 %).");

  const succ = card(page, "Kanal-Erfolg").getByRole("listitem");
  await expect(succ.nth(0)).toContainText("Online");
  await expect(succ.nth(0).locator("b")).toHaveText("15");
  await expect(succ.nth(0)).toContainText("3 Termine aus 20 Kontaktversuchen");
  await expect(card(page, "Kanal-Erfolg").getByRole("listitem").filter({ hasText: "Calls" })).toContainText("5 Kontaktversuche, zu wenig für eine Quote (ab 10)");

  const heat = card(page, "Aktivität 2026");
  await expect(heat).toContainText("Volle Farbe heißt: Tagesziel deiner Kanal-Aufgaben");
  // Am Rechner das Jahr, am Handy der Monatskalender: beide nennen denselben Tag gleich.
  const day = heat.locator('[aria-label="1. Dezember 2026: 15 Kontaktversuche von 20"]').filter({ visible: true });
  await day.click();
  await expect(page).toHaveURL(/\/cockpit\/tag$/);
  await expect(page.getByLabel("Tag wählen")).toHaveValue("2026-12-01");
});
