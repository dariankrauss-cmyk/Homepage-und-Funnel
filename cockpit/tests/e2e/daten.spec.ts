import { counter, expect, openDay, test } from "./fixtures";

const prototype = {
  app: "praelux-planung",
  // Reihenfolge der alten Zähler: Gym, Calls, Morgen, Abend, Kurs, Online, Offline, TTV, Glaube, Abschluss
  days: { "2026-12-01": { t: [1, 3, 0, 0, 0, 7, 2, 1, 0, 0], note: "aus der alten Tabelle" } },
  npl: [{ vn: "Erika", nn: "Beispiel", pot: "Vertriebspartner", prio: "Hoch", term: "Ja" }],
};

async function choose(page: import("@playwright/test").Page, name: string, content: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Sicherung wählen" }).click();
  await (await chooser).setFiles({ name, mimeType: "application/json", buffer: Buffer.from(content) });
}

const kpi = (page: import("@playwright/test").Page, label: string) => page.locator(".kpi", { hasText: label }).locator(".vl");

test("Sicherung aus dem Prototyp übernehmen", async ({ page }) => {
  await page.goto("/cockpit/daten");
  await choose(page, "sicherung.json", JSON.stringify(prototype));
  await expect(page.getByRole("status")).toHaveText("Eingelesen: 1 Tage, 1 neue Kontakte, 10 Aufgaben mit ihren Fassungen.");
  await expect(kpi(page, "Tage mit Einträgen")).toHaveText("1");
  await expect(kpi(page, "Kontakte in der NPL")).toHaveText("1");
  // derselbe Kontakt ein zweites Mal wird übersprungen
  await choose(page, "sicherung.json", JSON.stringify(prototype));
  await expect(page.getByRole("status")).toContainText("0 neue Kontakte");
  await expect(kpi(page, "Kontakte in der NPL")).toHaveText("1");
  await page.getByRole("link", { name: "Tagesplanung" }).click();
  await openDay(page, "2026-12-01");
  await expect(counter(page, "Online-Akquise")).toHaveText(/^7\s*\/\s*10$/);
  await expect(counter(page, "Calls")).toHaveText(/^3\s*\/\s*3$/);
  await expect(page.getByRole("textbox", { name: "Tagesnotiz" })).toHaveValue("aus der alten Tabelle");
});

test("Eine fremde Datei wird abgelehnt und ändert nichts", async ({ page }) => {
  await page.goto("/cockpit/daten");
  await choose(page, "fremd.json", JSON.stringify({ app: "irgendwas", days: { "2026-12-01": {} } }));
  await expect(page.getByRole("status")).toBeVisible();
  await expect(page.getByRole("status")).not.toContainText("Eingelesen");
  await expect(kpi(page, "Tage mit Einträgen")).toHaveText("0");
  await choose(page, "kaputt.json", "{ das ist kein JSON");
  await expect(page.getByRole("status")).toHaveText("Die Datei ist keine gültige JSON-Sicherung.");
});

test("Sicherung herunterladen und wieder einlesen ergibt denselben Stand", async ({ page }) => {
  await page.goto("/cockpit/daten");
  await choose(page, "sicherung.json", JSON.stringify(prototype));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Sicherung (JSON) herunterladen" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("cockpit-sicherung-2026-12-06.json");
  const saved = JSON.parse(await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8")));
  expect(saved.app).toBe("cockpit");
  expect(saved.days["2026-12-01"].counts).toMatchObject({ online: 7, calls: 3 });
  expect(saved.contacts).toHaveLength(1);
});
