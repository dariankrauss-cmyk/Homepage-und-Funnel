import { at, expect, expertView, test } from "./fixtures";
import { seed } from "./seed";

const progress = (page: import("@playwright/test").Page, box: string, row: string) =>
  page.locator(".grid.g3 > div", { has: page.getByText(box, { exact: true }) }).locator("div", { has: page.getByText(row, { exact: true }) }).last();

test("Ziele setzen: der Fortschritt rechnet dagegen, die Woche hat kein Ziel", async ({ page }) => {
  await expertView(page);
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
  // Sind Ziele gesetzt, stehen sie in einer Zeile; die Felder sind eingeklappt.
  const editor = page.locator("details.gedit");
  await expect(editor.locator("summary")).toContainText("MonatTermine 10");
  await expect(editor.locator("summary")).toContainText("JahrUmsatz 120.000 €");
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Termine" })).toBeHidden();
  await editor.getByText("Ziele bearbeiten").click();
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Termine" })).toHaveValue("10");
  await expect(page.getByRole("spinbutton", { name: "Jahresziel Umsatz (€)" })).toHaveValue("120000");
});

test("Kompaktansicht: Wochen-Box, Monatstabelle und Rechenwege nur in der Expertenansicht", async ({ page }) => {
  await seed(page, "/cockpit/ziele", { goals: { "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 10000 } } });
  await expect(page.getByRole("region", { name: "Monate 2026" })).toBeHidden();
  await expect(page.getByText("Diese Woche", { exact: true })).toBeHidden();
  await expect(sim(page).getByText("10.000 € ÷ 2.500 € je Abschluss = 4")).toBeHidden();
  await page.getByRole("button", { name: "Expertenansicht einschalten" }).click();
  await expect(page.getByRole("region", { name: "Monate 2026" })).toBeVisible();
  await expect(page.getByText("Diese Woche", { exact: true })).toBeVisible();
  await expect(sim(page).getByText("10.000 € ÷ 2.500 € je Abschluss = 4")).toBeVisible();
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
  await expertView(page);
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

const sim = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Zielrechner" });
const field = (page: import("@playwright/test").Page, label: RegExp) => sim(page).getByRole("spinbutton", { name: label });
const step = (page: import("@playwright/test").Page, label: string) =>
  sim(page).locator(".sim-step").filter({ has: page.getByText(label, { exact: true }) });

test("Zielrechner: Startwerte sind gekennzeichnet, jeder Schritt zeigt seine Rechnung", async ({ page }) => {
  await expertView(page);
  await seed(page, "/cockpit/ziele", { goals: { "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 10000 } } });
  await expect(field(page, /^Umsatzziel im Monat \(€\) Monatsziel$/)).toHaveValue("10000");
  await expect(field(page, /^Arbeitstage im Monat Kalender$/)).toHaveValue("23");
  // Ohne eigene Daten: neutrale Startwerte, deutlich als solche markiert. Ohne erfasste
  // Rückmeldungen rechnet der Rechner direkt mit der Terminquote je Kontaktversuch.
  await expect(field(page, /^Umsatz je Abschluss \(€\) Startwert$/)).toHaveValue("2500");
  await expect(field(page, /^Abschlussquote \(%\) Startwert$/)).toHaveValue("25");
  await expect(field(page, /^Terminquote \(%\) Startwert$/)).toHaveValue("6");
  await expect(sim(page).getByRole("checkbox", { name: "Über Rückmeldungen rechnen" })).not.toBeChecked();
  await expect(sim(page).locator(".sim-unsure")).toContainText("Alle Annahmen sind Startwerte ohne eigene Daten");

  await expect(step(page, "Abschlüsse")).toContainText("10.000 € ÷ 2.500 € je Abschluss = 4");
  await expect(step(page, "Termine")).toContainText("4 Abschlüsse ÷ 25 % Abschlussquote = 16");
  await expect(step(page, "Kontaktversuche")).toContainText("16 Termine ÷ 6 % Terminquote = 266,7, aufgerundet 267");
  await expect(step(page, "Kontaktversuche pro Arbeitstag").locator("b")).toHaveText("11,6");
  await expect(step(page, "Kontaktversuche pro Arbeitstag")).toContainText("267 ÷ 23 Arbeitstage");
  const kpi = sim(page).getByRole("group", { name: "Ergebnis des Zielrechners" });
  await expect(kpi).toContainText("Nötig pro Arbeitstag11,6");
  await expect(kpi).toContainText("Noch zu wenig Daten");

  // Über Rückmeldungen: zwei Quoten statt einer, mit Startwerten 30 % und 20 %.
  await sim(page).getByRole("checkbox", { name: "Über Rückmeldungen rechnen" }).check();
  await expect(field(page, /^Terminquote je Rückmeldung \(%\) Startwert$/)).toHaveValue("30");
  await expect(field(page, /^Rückmeldequote \(%\) Startwert$/)).toHaveValue("20");
  await expect(step(page, "Rückmeldungen")).toContainText("16 Termine ÷ 30 % Terminquote je Rückmeldung = 53,3, aufgerundet 54");
  await expect(step(page, "Kontaktversuche").locator("b")).toHaveText("270");
});

test("Zielrechner: Eigene Annahmen sind markiert, bleiben gespeichert und lassen sich zurücknehmen", async ({ page }) => {
  await seed(page, "/cockpit/ziele", { goals: { "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 10000 } } });
  const close = field(page, /^Abschlussquote/);
  await close.fill("50");
  // Während du tippst, rechnet der Rechner schon mit.
  await expect(step(page, "Termine").locator("b")).toHaveText("8");
  await close.press("Enter");
  await expect(field(page, /^Abschlussquote \(%\) eigene Annahme$/)).toHaveValue("50");
  await expect(sim(page).locator("[data-field=closeRate]")).toContainText("Von dir eingegeben. Der Startwert ist 25 %.");
  await page.reload();
  await expect(field(page, /^Abschlussquote \(%\) eigene Annahme$/)).toHaveValue("50");
  await expect(step(page, "Termine")).toContainText("4 Abschlüsse ÷ 50 % Abschlussquote = 8");

  await sim(page).locator("[data-field=closeRate]").getByRole("button", { name: "Startwert nehmen" }).click();
  await expect(field(page, /^Abschlussquote \(%\) Startwert$/)).toHaveValue("25");
  await expect(step(page, "Termine").locator("b")).toHaveText("16");

  // Ungültiges wird nicht übernommen und sagt, warum.
  await field(page, /^Abschlussquote/).fill("0");
  await field(page, /^Abschlussquote/).press("Enter");
  await expect(sim(page).getByRole("alert")).toHaveText("Bitte eine Quote über 0 bis 100 % eingeben.");
  await expect(field(page, /^Abschlussquote \(%\) Startwert$/)).toHaveValue("25");

  // Ein anderes Umsatzziel ist ein Gedankenspiel; das Monatsziel bleibt.
  await field(page, /^Umsatzziel/).fill("20000");
  await field(page, /^Umsatzziel/).press("Tab");
  await expect(field(page, /^Umsatzziel im Monat \(€\) eigene Angabe$/)).toHaveValue("20000");
  await expect(step(page, "Abschlüsse").locator("b")).toHaveText("8");
  await sim(page).getByRole("button", { name: "Monatsziel übernehmen" }).click();
  await expect(field(page, /^Umsatzziel im Monat \(€\) Monatsziel$/)).toHaveValue("10000");
  await expect(page.locator("details.gedit summary")).toContainText("Umsatz 10.000 €");
});

test("Zielrechner nimmt Quoten aus deinen Daten, vergleicht mit deinem Tempo und nennt Hebel", async ({ page }) => {
  const days: Record<string, Record<string, unknown>> = {};
  for (let d = 7; d <= 30; d++) days[`2026-11-${String(d).padStart(2, "0")}`] = { counts: { online: 20 }, appointments: { online: 1 }, clients: d % 2, revenue: d % 2 ? 3000 : 0 };
  for (let d = 1; d <= 6; d++) days[`2026-12-0${d}`] = { counts: { online: 20 } };
  await seed(page, "/cockpit/ziele", { days, goals: { "2026-12": { appointments: 0, clients: 0, partners: 0, revenue: 24000 } } });
  await expect(field(page, /^Umsatz je Abschluss \(€\) aus deinen Daten$/)).toHaveValue("3000");
  await expect(sim(page).locator("[data-field=revenuePerClient]")).toContainText("36.000 € Umsatz, Mandanten: 12 (12 Monate)");
  await expect(field(page, /^Abschlussquote \(%\) aus deinen Daten$/)).toHaveValue("50");
  await expect(sim(page).locator("[data-field=closeRate]")).toContainText("Mandanten: 12 aus 24 Terminen (90 Tage)");
  // Dieselbe Terminquote wie in der Leistungskette: Termine je Kontaktversuch aus dem Tagesprotokoll.
  await expect(field(page, /^Terminquote \(%\) aus deinen Daten$/)).toHaveValue("4");
  await expect(sim(page).locator("[data-field=apptRate]")).toContainText("24 Termine aus 600 Kontaktversuchen (90 Tage)");
  await expect(sim(page).locator(".sim-unsure")).toHaveCount(0);

  // 8 Abschlüsse, 16 Termine, 400 Kontaktversuche in 23 Arbeitstagen: 17,4 pro Tag bei Tempo 20.
  const kpi = sim(page).getByRole("group", { name: "Ergebnis des Zielrechners" });
  await expect(kpi).toContainText("Nötig pro Arbeitstag17,4");
  await expect(kpi).toContainText("Dein Tempo20");
  await expect(kpi).toContainText("Kontaktversuche je gezähltem Tag in den letzten 28 Tagen.");
  await expect(kpi).toContainText("115 %");
  await expect(kpi).toContainText("Das reicht für das Monatsziel.");
  await expect(sim(page).locator(".sim-lev")).toHaveCount(0);

  // Mehr Umsatz: 20 Abschlüsse, 40 Termine, 1.000 Kontaktversuche, 43,5 pro Tag. Faktor 2,17.
  await field(page, /^Umsatzziel/).fill("60000");
  await field(page, /^Umsatzziel/).press("Tab");
  await expect(kpi).toContainText("Für das Monatsziel reicht es nicht.");
  const lev = sim(page).locator(".sim-lev");
  await expect(lev).toContainText("eine dieser Änderungen reicht");
  await expect(lev.locator("li").nth(0)).toContainText(/^Kontaktversuche pro Arbeitstag.*20.*43,5$/);
  await expect(lev.locator("li").nth(1)).toContainText(/^Umsatz je Abschluss.*3\.000 €.*6\.522 €$/);
  await expect(lev.locator("li").nth(2)).toContainText(/^Terminquote.*4 %.*8,7 %$/);
  // Eine Abschlussquote über 100 % ist kein Hebel.
  await expect(lev.locator("li")).toHaveCount(3);
});

test("Prognose rechnet das Monatsziel hoch und zeigt die Rechnung", async ({ page }) => {
  await seed(page, "/cockpit/ziele", {
    days: { "2026-12-02": { counts: {}, appointments: { online: 3 } }, "2026-12-05": { counts: {}, appointments: { calls: 3 } } },
    goals: { "2026-12": { appointments: 20, clients: 4, partners: 0, revenue: 0 } },
  });
  const fc = page.getByRole("region", { name: "Prognose" });
  const termine = fc.locator(".fc-r", { hasText: "Termine" });
  await expect(termine.locator(".pill")).toHaveText("auf Kurs");
  await expect(termine).toContainText("6 von 20 · Hochrechnung 31 · erreicht ca. 20. Dez");
  await expect(termine).toContainText("Bisher 6 in 6 Tagen, also 1 pro Tag. Hochgerechnet auf 31 Tage: 31.");
  const mandanten = fc.locator(".fc-r", { hasText: "Mandanten" });
  await expect(mandanten.locator(".pill")).toHaveText("hinter Plan");
  await expect(mandanten).toContainText("nötig 0,2 pro Tag");
});

test("Schnellzugriff „Zielrechner öffnen“ springt direkt zum Rechner", async ({ page }) => {
  await page.goto("/cockpit");
  const palette = page.getByRole("dialog", { name: "Befehlspalette" });
  // Das Kürzel greift, sobald die Seite bereit ist; unter Last kann das nach
  // dem load-Ereignis sein. Strg K öffnet nur, ein zweiter Druck schadet nicht.
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible({ timeout: 1000 });
  }).toPass();
  await palette.getByRole("combobox", { name: "Suchen oder Befehl eingeben" }).fill("zielrechner");
  await palette.getByRole("option", { name: /Zielrechner öffnen/ }).click();
  await expect(page).toHaveURL(/\/cockpit\/ziele#zielrechner$/);
  await expect(sim(page)).toBeInViewport();
});

test("Eigene Begriffe: Ziele, Zielzeile und Prognose nennen deine Felder", async ({ page }) => {
  await seed(page, "/cockpit/ziele", {
    days: { "2026-12-02": { counts: {}, appointments: { online: 3 }, clients: 1 } },
    goals: { "2026-12": { appointments: 20, clients: 4, partners: 1, revenue: 0 } },
    closing: { names: { clients: "Kunden", partners: "Empfehlungsgeber" }, extra: [], removed: [] },
  });
  await expect(page.locator("details.gedit summary")).toContainText("MonatTermine 20 · Kunden 4 · Empfehlungsgeber 1");
  const fc = page.getByRole("region", { name: "Prognose" });
  await expect(fc.locator(".fc-r", { hasText: "Kunden" })).toContainText("1 von 4");
  await expect(fc).not.toContainText("Mandanten");
  await page.locator("details.gedit").getByText("Ziele bearbeiten").click();
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Kunden" })).toHaveValue("4");
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Empfehlungsgeber" })).toHaveValue("1");
});
