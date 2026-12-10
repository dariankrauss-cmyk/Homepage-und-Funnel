import { asPlan, expect, expertView, test } from "./fixtures";
import { contact, seed } from "./seed";

// Die Analyse prüft hier alle Karten mit Rechenweg: Das ist die Expertenansicht.
// Was die Kompaktansicht zeigt, prüft der Test am Ende der Datei.
test.beforeEach(async ({ page }) => expertView(page));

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
  // Ohne Vorwoche kein Prozentwert, sondern ein Strich beim Vergleich
  await expect(card(page, "Verlauf").getByRole("status")).toHaveText("0 Termine bis heute Vorwoche bis zum gleichen Tag: –");
  // Leere Diagramme sagen, was fehlt, und stehen ohne Legende da.
  await expect(card(page, "Leistungsprofil")).toContainText("Noch kein Profil");
  await expect(card(page, "Leistungsprofil").locator(".lgd")).toHaveCount(0);
  await expect(card(page, "Umsatzentwicklung")).toContainText("Sobald du Umsatz einträgst");
  await expect(card(page, "Umsatzentwicklung").locator(".lgd")).toHaveCount(0);
  await expect(card(page, "Umsatzentwicklung").getByText("Monatswerte")).toHaveCount(0);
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

test("Der Zeitraum gilt für Analyse und Dashboard gemeinsam", async ({ page }) => {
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

test("Verlauf: Kennzahl wählbar, Vorzeitraum gestrichelt daneben, mit Pfeiltasten lesbar", async ({ page }) => {
  await seed(page, "/cockpit/auswertung", {
    days: {
      "2026-11-24": { counts: { online: 4 }, appointments: { online: 1 } },
      "2026-11-25": { counts: { online: 6 } },
      "2026-12-01": { counts: { online: 10, calls: 5 }, appointments: { online: 2, calls: 1 } },
      "2026-12-02": { counts: { online: 10 }, appointments: { online: 1 } },
    },
  });
  const v = card(page, "Verlauf");
  const line = v.getByRole("status");
  // Woche bis heute gegen die Vorwoche bis zum gleichen Tag
  await expect(line).toContainText("4 Termine bis heute");
  await expect(line).toContainText("Vorwoche bis zum gleichen Tag: 1 Termin");
  await expect(v.locator("path.cmp")).toHaveCount(1);
  await v.getByLabel("Vorwoche gestrichelt").uncheck();
  await expect(v.locator("path.cmp")).toHaveCount(0);
  await v.getByLabel("Vorwoche gestrichelt").check();
  await expect(v.locator("path.cmp")).toHaveCount(1);

  const metric = v.getByRole("group", { name: "Kennzahl im Verlauf" });
  await metric.getByRole("button", { name: "Kontaktversuche" }).click();
  await expect(metric.getByRole("button", { name: "Kontaktversuche" })).toHaveAttribute("aria-pressed", "true");
  await expect(line).toContainText("25 Kontaktversuche bis heute");
  await expect(line).toContainText("Vorwoche bis zum gleichen Tag: 10 Kontaktversuche");

  // Tastatur: Fokus auf das Diagramm wählt den letzten Tag mit Daten, Pfeile wandern.
  const chart = v.getByRole("group", { name: /^Kontaktversuche im Verlauf\./ });
  await chart.focus();
  const tip = v.locator(".tip");
  await expect(tip).toHaveText("So 6. Dez: 0 Kontaktversuche · Vorwoche (29. Nov): 0 Kontaktversuche");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  await expect(tip).toHaveText("Mi 2. Dez: 10 Kontaktversuche · Vorwoche (25. Nov): 6 Kontaktversuche");
  await page.keyboard.press("Home");
  // Vor dem ersten Eintrag steht „keine Daten“ statt 0; vorgelesen wird dasselbe.
  await expect(tip).toHaveText("Mo 30. Nov: 0 Kontaktversuche · Vorwoche (23. Nov): keine Daten");
  await expect(chart.locator("[aria-live]")).toHaveText("Mo 30. Nov: 0 Kontaktversuche · Vorwoche (23. Nov): keine Daten");

  // Tagesleistung ist ein Durchschnitt: (4 + 2) von 12 Gewichtspunkten an zwei Tagen, über 7 Arbeitstage
  await metric.getByRole("button", { name: "Tagesleistung" }).click();
  await expect(line).toContainText("7 % im Durchschnitt bis heute");
});

test("Soll und Ist zählt ab dem ersten Eintrag; das Leistungsprofil nennt seine Grundlage", async ({ page }) => {
  await seed(page, "/cockpit/auswertung", {
    days: {
      "2026-12-01": { counts: { online: 10, calls: 15 }, appointments: { online: 2 } },
      "2026-12-02": { counts: { online: 10, sport: 1 } },
      "2026-12-04": { counts: {}, rest: true },
    },
    goals: { "2026-12": { appointments: 31, clients: 0, partners: 0, revenue: 0 } },
  });
  const si = card(page, "Soll und Ist");
  await expect(si).toContainText("1 von 8 Aufgaben im Soll");
  // Soll ab dem ersten Eintrag am 1.12., ohne Ruhetag: 5 Arbeitstage, nicht 7
  const bars = si.getByRole("img", { name: "Soll-Ist-Vergleich" });
  await expect(bars).toContainText("Online-Akquise20 / 50");
  await expect(bars).toContainText("Calls15 / 15");

  const pr = card(page, "Leistungsprofil");
  await expect(pr.getByRole("img", { name: "Leistungsprofil im Vergleich" })).toBeVisible();
  // Business: (50 % + 25 % + 0 + 0 + 0) ÷ 5; Output: 2 Termine gegen 6 anteilige (31 im Dezember, 6 Tage)
  await expect(pr.locator("tbody tr")).toHaveText([
    "BusinessDurchschnitt über 5 Arbeitstage15 %–",
    "GesundheitDurchschnitt über 5 Arbeitstage20 %–",
    "EntwicklungDurchschnitt über 5 Arbeitstage0 %–",
    "RoutinenDurchschnitt über 5 Arbeitstage0 %–",
    "Outputgegen das anteilige Monatsziel33 %–",
  ]);
});

const REVENUE = {
  days: {
    "2025-03-10": { counts: {}, revenue: 800 },
    "2025-12-10": { counts: {}, revenue: 1000, clients: 1 },
    "2026-02-10": { counts: {}, revenue: 2000, clients: 1 },
    "2026-06-15": { counts: {}, revenue: 3000, clients: 2 },
    "2026-12-02": { counts: {}, revenue: 1200, clients: 1 },
  },
  goals: {
    "2026-06": { appointments: 0, clients: 0, partners: 0, revenue: 2500 },
    "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 2000 },
  },
};

test("Umsatzentwicklung: zwölf Monate mit Zielmarken, seit Jahresbeginn gegen das Vorjahr", async ({ page }) => {
  await seed(page, "/cockpit/auswertung", REVENUE);
  const u = card(page, "Umsatzentwicklung");
  await expect(u.locator(".ana-stat")).toHaveText([
    "Seit Jahresbeginn6.200 €▲ 675 %Vorjahr bis 6. Dez: 800 €, erfasst erst ab 10. Mär",
    "Jahresziel 2026138 %6.200 € von 4.500 €, Summe aus 2 Monatszielen",
    "Ø je voller Monat455 €aus 11 vollen Monaten",
    "Umsatz je Mandant1.550 €6.200 € aus 4 Mandanten",
    "Bester Monat3.000 €Juni 2026",
  ]);
  const chart = u.getByRole("img", { name: "Umsatz je Monat" });
  await expect(chart.locator("rect.mbar")).toHaveCount(3);
  await expect(chart.locator("rect.mbar.part")).toHaveCount(1);
  await expect(chart.locator("line.mgoal")).toHaveCount(2);

  await u.getByRole("group", { name: /^Umsatz je Monat\./ }).focus();
  const tip = u.locator(".tip");
  await expect(tip).toHaveText("Dezember 2026 bis heute: 1.200 € · Ziel 2.000 €");
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
  await expect(tip).toHaveText("Juni 2026: 3.000 € · Ziel 2.500 €");
  await page.keyboard.press("Home");
  await expect(tip).toHaveText("Januar 2026: 0 €");

  await u.getByText("Monatswerte").click();
  const rows = u.locator("table tbody tr");
  await expect(rows).toHaveCount(12);
  await expect(rows.last()).toHaveText("Dezember 2026bis heute1.200 €2.000 €1");
});

test("PLUS: Umsatzentwicklung im Verlauf des Tarifs; das Vorjahr fehlt mit Grund statt mit 0", async ({ page }) => {
  await asPlan(page, "plus");
  await seed(page, "/cockpit/auswertung", REVENUE);
  await expect(card(page, "Umsatzentwicklung").locator(".ana-stat").first())
    .toHaveText("Seit Jahresbeginn6.200 €Das Vorjahr liegt vor dem Verlauf deines Tarifs.");
  await expect(card(page, "Drill-down")).toBeVisible();
});

test("Kompaktansicht: Leistungskette und Diagramme sofort, Einzelkennzahlen und Rechenwege auf Wunsch", async ({ page }) => {
  // Überschreibt die Expertenansicht aus beforeEach (Skripte laufen in Reihenfolge).
  await page.addInitScript(() => localStorage.setItem("cockpit-prefs", JSON.stringify({ view: "compact" })));
  await page.goto("/cockpit/auswertung");
  await expect(card(page, "Leistungskette")).toBeVisible();
  await expect(card(page, "Verlauf")).toBeVisible();
  await expect(card(page, "Konversion über alle Stufen")).toBeVisible();
  // Quoten bleiben sichtbar, ihr Rechenweg und die einzelnen Zählerkacheln nicht.
  await expect(card(page, "Terminierungsquote")).toBeVisible();
  await expect(card(page, "Terminierungsquote").getByText("So wird gerechnet")).toBeHidden();
  await expect(page.locator("main .kpis")).toBeHidden();
  await expect(card(page, "Drill-down")).toBeHidden();
  await expect(card(page, "Verlauf").getByText("So wird gerechnet")).toBeHidden();
  await page.getByRole("button", { name: "Expertenansicht einschalten" }).click();
  await expect(page.getByRole("switch", { name: "Expertenansicht" })).toHaveAttribute("aria-checked", "true");
  await expect(card(page, "Terminierungsquote").getByText("So wird gerechnet")).toBeVisible();
  await expect(page.locator("main .kpis")).toBeVisible();
  await expect(card(page, "Drill-down")).toBeVisible();
  await expect(card(page, "Verlauf").getByText("So wird gerechnet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Expertenansicht einschalten" })).toBeHidden();
});
