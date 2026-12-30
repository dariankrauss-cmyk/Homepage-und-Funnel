import { counter, expect, openDay, test } from "./fixtures";
import { seed } from "./seed";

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

const old = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Kontakte aus der früheren Namensliste" });

test("Sicherung aus dem Prototyp übernehmen", async ({ page }) => {
  await page.goto("/cockpit/daten");
  // Ohne gespeicherte Kontakte gibt es keine Karte dafür.
  await expect(old(page)).toHaveCount(0);
  await choose(page, "sicherung.json", JSON.stringify(prototype));
  await expect(page.getByRole("status")).toHaveText("Eingelesen: 1 Tage, 10 Aufgaben mit ihren Fassungen, 1 neue Kontakte.");
  await expect(kpi(page, "Tage mit Einträgen")).toHaveText("1");
  await expect(old(page)).toContainText("Deine 1 Kontakt bleibt trotzdem gespeichert");
  // derselbe Kontakt ein zweites Mal wird übersprungen
  await choose(page, "sicherung.json", JSON.stringify(prototype));
  await expect(page.getByRole("status").first()).not.toContainText("neue Kontakte");
  await expect(old(page)).toContainText("Deine 1 Kontakt bleibt trotzdem gespeichert");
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
  expect(saved.v).toBe(2);
});

test("Kontakte der früheren Namensliste als CSV mitnehmen", async ({ page }) => {
  await page.goto("/cockpit/daten");
  await choose(page, "sicherung.json", JSON.stringify(prototype));
  const [dl] = await Promise.all([page.waitForEvent("download"), old(page).getByRole("button", { name: "Kontakte als CSV" }).click()]);
  expect(dl.suggestedFilename()).toBe("cockpit-kontakte-2026-12-06.csv");
  const csv = (await (await import("node:fs/promises")).readFile(await dl.path())).toString("utf8").replace(/^\uFEFF/, "").split("\r\n").filter(Boolean);
  expect(csv[0]).toBe("Name;Kontaktmöglichkeit;Potenzial;Priorität;Status;Nächste Aktion;Follow-up;Letzter Kontakt;Kontaktnähe;Kontaktstopp;Notiz");
  expect(csv).toHaveLength(2);
  expect(csv[1]).toMatch(/^Erika Beispiel;;Vertriebspartner;Hoch;/);
  await expect(old(page).getByRole("status")).toHaveText("CSV gespeichert.");
});

test("Rückmeldungen und eigene Begriffe stehen in der Sicherung und kommen beim Einlesen zurück", async ({ page }) => {
  await seed(page, "/cockpit/daten", {
    days: { "2026-12-01": { counts: { online: 10 }, responses: 3, appointments: { online: 1 }, extra: { xpolicen0001: 2 } } },
    closing: { names: { clients: "Kunden" }, extra: [{ id: "xpolicen0001", name: "Policen" }], removed: [] },
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Sicherung (JSON) herunterladen" }).click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
  const saved = JSON.parse(text);
  expect(saved.days["2026-12-01"]).toMatchObject({ responses: 3, extra: { xpolicen0001: 2 } });
  expect(saved.closing).toMatchObject({ names: { clients: "Kunden" }, extra: [{ id: "xpolicen0001", name: "Policen" }] });

  // Leeres Gerät, Sicherung einlesen: Begriffe, Felder und Werte sind wieder da.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
  await choose(page, "sicherung.json", text);
  await expect(page.getByRole("status").first()).toContainText("2 eigene Begriffe für Abschlüsse");
  await page.getByRole("link", { name: "Tagesplanung" }).click();
  await openDay(page, "2026-12-01");
  await expect(page.getByRole("spinbutton", { name: "Rückmeldungen" })).toHaveValue("3");
  await expect(page.getByRole("spinbutton", { name: "Kunden" })).toHaveValue("0");
  await expect(page.getByRole("spinbutton", { name: "Policen" })).toHaveValue("2");
});
