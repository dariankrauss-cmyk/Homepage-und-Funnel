import { asPlan, at, expect, expertView, openDay, openPlanner, plus, test } from "./fixtures";
import { seed } from "./seed";

// Die Kennzahl-Kacheln sind Detailkacheln: sie stehen in der Expertenansicht.
test("Summen vergleichen auf gleichem Stand: Mittwoch gegen Mittwoch der Vorwoche", async ({ page }) => {
  await expertView(page);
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
  await expertView(page);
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
  // In den Details des Lagebilds (Kompaktansicht) wie in der Kennzahl-Kachel (Expertenansicht).
  await page.getByRole("button", { name: "Lagebild öffnen" }).click();
  const lage = page.getByRole("dialog", { name: "Lagebild" });
  await expect(lage.getByRole("region", { name: "Stand" }).locator(".lc-mini div", { hasText: "Woche" }).locator("dd")).toContainText("100 %");
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: "Expertenansicht" }).click();
  await expect(page.locator(".kpi", { hasText: "Woche" }).first().locator(".vl")).toHaveText("100 %");
});

test("Zeitraum wechseln ändert Zahlen und Beschriftung", async ({ page }) => {
  await page.goto("/cockpit");
  await page.getByRole("button", { name: "Monat", exact: true }).click();
  await expect(page.getByText("Dezember 2026 · Vergleich mit dem Vormonat bis zum gleichen Tag")).toBeVisible();
  await page.getByRole("button", { name: "Zeitraum", exact: true }).click();
  await page.getByLabel("Von", { exact: true }).fill("2026-11-01");
  await expect(page.getByText("1. Nov – 6. Dez · Vergleich mit gleich vielen Tagen direkt davor")).toBeVisible();
  // Die Details folgen dem Zeitraum.
  await page.getByRole("button", { name: "Lagebild öffnen" }).click();
  await expect(page.getByRole("dialog", { name: "Lagebild" }).getByText("1. Nov – 6. Dez", { exact: true }).first()).toBeVisible();
});

test("Ein Tag in der Übersicht öffnet ihn in der Tagesplanung", async ({ page }) => {
  await page.goto("/cockpit");
  // Das Widget zeigt die letzten Wochen als Punkte; die Jahresübersicht mit einzelnen Tagen steht in den Details.
  await expect(page.getByRole("region", { name: "Disziplin", exact: true }).getByRole("img", { name: /^Letzte \d Wochen:/ })).toBeVisible();
  await page.getByRole("button", { name: "Disziplin öffnen" }).click();
  await page.getByRole("dialog", { name: "Disziplin" }).getByLabel(/^1\. Dezember 2026:/).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/cockpit\/tag$/);
  await expect(page.getByLabel("Tag wählen")).toHaveValue("2026-12-01");
});

test("Erkenntnisse nennen nur, was aus deinen Eingaben folgt, mit Beleg oder Vermutung", async ({ page }) => {
  await asPlan(page, "premium");
  await seed(page, "/cockpit", {
    days: { "2026-12-01": { counts: { online: 10, calls: 4 }, appointments: { online: 2 } }, "2026-12-02": { counts: { online: 5 } } },
    goals: { "2026-12": { appointments: 20, clients: 0, partners: 0, revenue: 0 } },
  });
  // Auf dem Dashboard: Anzahl und die wichtigsten Punkte; jede Erkenntnis mit Beleg in den Details.
  const widget = page.getByRole("region", { name: "Erkenntnisse", exact: true });
  await expect(widget.locator(".gl-rows li").first()).toBeVisible();
  await expect(widget).not.toContainText(/NaN|undefined|Infinity/);
  await page.getByRole("button", { name: "Erkenntnisse öffnen" }).click();
  const card = page.getByRole("dialog", { name: "Erkenntnisse" });
  await expect(card).not.toContainText(/NaN|undefined|Infinity/);
  // Jede Erkenntnis trägt sichtbar, ob sie belegt oder vermutet ist, nicht nur als Farbe.
  const items = card.locator(".si");
  await expect(items.first()).toBeVisible();
  for (const item of await items.all()) await expect(item).toContainText(/Beleg|Vermutung/);
});

test("Lagebild: Stand, Kurs, Potenzial und Heute tun auf einen Blick", async ({ page }) => {
  await asPlan(page, "plus");
  await seed(page, "/cockpit", {
    days: { "2026-12-01": { counts: { online: 10, calls: 4 }, appointments: { online: 2 } }, "2026-12-02": { counts: { online: 5 } } },
    goals: { "2026-12": { appointments: 20, clients: 0, partners: 0, revenue: 0 } },
  });
  // Auf einen Blick: Ring für heute und der Kurs je Monatsziel als Balken mit Soll-Marke.
  const glance = page.getByRole("region", { name: "Lagebild", exact: true });
  await expect(glance.locator(".gl-rows li", { hasText: "Termine" }).locator(".gl-rv")).toHaveText("2 / 20");
  await expect(glance).not.toContainText(/NaN|undefined/);
  // Alles Weitere beim Anklicken.
  await page.getByRole("button", { name: "Lagebild öffnen" }).click();
  const lage = page.getByRole("dialog", { name: "Lagebild" });
  await expect(lage.getByRole("heading", { level: 3 })).toHaveText(["Stand", /^Kurs/, /^Potenzial/, "Heute tun"]);
  // Kurs: 2 von 20 Terminen an Tag 6 von 31 ist unter dem anteiligen Soll; der Status steht als Wort da.
  const termine = lage.getByRole("region", { name: /^Kurs/ }).locator(".kr", { hasText: "Termine" });
  await expect(termine.locator(".kr-v")).toHaveText("2 / 20");
  await expect(termine.locator(".kr-s")).toHaveText("▼ hinter Plan");
  await expect(termine.getByRole("img")).toHaveAttribute("aria-label", "10 % des Ziels erreicht, Soll bis heute 19 %");
  // Ohne PREMIUM: größter Rückstand aus den Tageszielen, Euro-Potenzial als ruhiger Hinweis.
  const pot = lage.getByRole("region", { name: /^Potenzial/ });
  await expect(pot).toContainText("Größter Rückstand. Offline-Akquise");
  await expect(pot.getByRole("link", { name: /Euro-Potenzial deiner ganzen Kette/ })).toHaveAttribute("href", /tarif/);
  await expect(lage.getByRole("region", { name: "Heute tun" })).not.toContainText(/NaN|undefined/);
});

test("Leistungskette: Ungezählte Rückmeldungen stehen als nicht erfasst da, gezählte rechnen mit", async ({ page }) => {
  await seed(page, "/cockpit", { days: { "2026-12-01": { counts: { online: 10 }, appointments: { online: 1 } } } });
  const chain = page.getByRole("group", { name: "Leistungskette" });
  await expect(chain.locator(".chs-l")).toHaveText(["Kontaktversuche", "Rückmeldungen", "Termine", "Abschlüsse", "Umsatz"]);
  await expect(chain.locator(".chs").nth(0).locator(".chs-v")).toHaveText("10");
  await expect(chain.locator(".chs").nth(1)).toContainText("–nicht erfasst");
  await expect(chain.locator(".chs").nth(2).locator(".chs-v")).toHaveText("1");
  await expect(page.locator(".chain-note")).toContainText("Rückmeldungen sind nicht erfasst. Zähl sie in der Tagesplanung unter „Ergebnisse des Tages“");

  // In der Tagesplanung gezählt, steht die Zahl in der Kette. Ohne gezählte Rückmeldungen in den
  // 90 Tagen davor gibt es noch keine eigene Rückmeldequote: Das sagt der Hinweis.
  await page.goto("/cockpit/tag");
  await page.getByLabel("Tag wählen").fill("2026-12-01");
  await page.getByRole("button", { name: "Rückmeldungen hinzufügen" }).click();
  await page.getByRole("button", { name: "Rückmeldungen hinzufügen" }).click();
  await expect(page.getByRole("spinbutton", { name: "Rückmeldungen" })).toHaveValue("2");
  await page.getByRole("link", { name: "Dashboard" }).first().click();
  await expect(chain.locator(".chs").nth(1).locator(".chs-v")).toHaveText("2");
  await expect(page.locator(".chain-note")).toContainText("Für eine eigene Rückmeldequote fehlen im Vergleichszeitraum genug erfasste Rückmeldungen.");
  await expect(page.locator(".chain-note")).not.toContainText("nicht erfasst");
});

test("Kompakt- und Expertenansicht: Schalter, Taste E und gespeicherte Wahl", async ({ page }) => {
  await page.goto("/cockpit");
  const sw = page.getByRole("switch", { name: "Expertenansicht" });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("[data-tile=kpis]")).toBeHidden();
  await expect(page.locator("[data-tile=lage]")).toBeVisible();
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-tile=kpis]")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Expertenansicht" })).toHaveAttribute("aria-checked", "true");
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("e");
  await expect(page.getByRole("switch", { name: "Expertenansicht" })).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("[data-tile=kpis]")).toBeHidden();
});
