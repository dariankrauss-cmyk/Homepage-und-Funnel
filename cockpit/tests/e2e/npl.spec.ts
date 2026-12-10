import type { Locator, Page } from "@playwright/test";
import { at, expect, overflowPx, test, TODAY } from "./fixtures";

/** Ein vollständiger Kontakt, wie die App ihn speichert. */
function contact(name: string, o: Record<string, unknown> = {}) {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]/g, "-"), name, reach: "", potential: "offen", proximity: "",
    priority: "mittel", status: "neu", maxStage: 0, lastContact: "", nextStep: "", followUp: "", note: "",
    age: "", job: "", income: "", topPartner: false, topClient: false, firstContact: "", wonAt: "", history: [],
    createdAt: 1, ...o,
  };
}

async function openNpl(page: Page) {
  await page.goto("/cockpit/npl");
  await expect(page.getByRole("heading", { name: "Namensliste", exact: true })).toBeVisible();
}

/** Legt Kontakte direkt im Gerätespeicher ab und lädt neu. */
async function seed(page: Page, list: ReturnType<typeof contact>[]) {
  await openNpl(page);
  await page.evaluate((contacts) => {
    const o = JSON.parse(localStorage.getItem("cockpit-v1")!);
    o.data.contacts = contacts;
    localStorage.setItem("cockpit-v1", JSON.stringify(o));
  }, list);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Namensliste", exact: true })).toBeVisible();
}

const rows = (page: Page) => page.locator("table.npl tbody tr");
const row = (page: Page, name: string) => rows(page).filter({ has: page.getByRole("button", { name, exact: true }) });
const kpi = (page: Page, label: string) => page.locator(".kpi", { has: page.getByText(label, { exact: true }) });

/** Blendet Spalten über die Spaltenwahl ein; die Wahl bleibt gespeichert. */
async function showColumns(page: Page, ...labels: string[]) {
  const pick = page.locator("details.colpick");
  await pick.locator("summary").click();
  for (const l of labels) await pick.getByRole("checkbox", { name: l, exact: true }).check();
  await pick.locator("summary").click();
}

async function openContact(page: Page, name: string): Promise<Locator> {
  await row(page, name).getByRole("button", { name, exact: true }).click();
  const dlg = page.getByRole("dialog", { name });
  await expect(dlg).toBeVisible();
  return dlg;
}

test("Schnellerfassung: Enter speichert und springt zurück zum Namen", async ({ page }) => {
  await openNpl(page);
  await expect(page.getByText("Noch keine Kontakte", { exact: true })).toBeVisible();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("Erika Muster");
  await page.getByRole("textbox", { name: "Kontaktmöglichkeit" }).fill("0171 2345");
  await page.getByRole("textbox", { name: "Kontaktmöglichkeit" }).press("Enter");
  await expect(row(page, "Erika Muster")).toContainText("Erstkontakt aufnehmen");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");
  await name.fill("Bernd Bau");
  await name.press("Enter");
  await expect(page.getByRole("status")).toHaveText("„Bernd Bau“ steht jetzt in der Liste.");
  await expect(rows(page)).toHaveCount(2);
  await expect(kpi(page, "Kontakte").locator(".vl")).toHaveText("2");
  await expect(kpi(page, "Kontakte")).toContainText("noch 98 bis 100");
  await showColumns(page, "Kontaktmöglichkeit");
  await expect(row(page, "Erika Muster")).toContainText("0171 2345");
  // ohne Namen passiert nichts
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
});

test("Kontakt bearbeiten: Schnellaktionen schreiben Status, Wiedervorlage und Verlauf", async ({ page }) => {
  await seed(page, [contact("Erika Muster")]);
  const dlg = await openContact(page, "Erika Muster");
  await dlg.getByRole("button", { name: "Heute kontaktiert" }).click();
  await expect(dlg.getByLabel("Status", { exact: true })).toHaveValue("kontaktiert");
  await dlg.getByRole("button", { name: "In 7 Tagen wieder" }).click();
  await expect(dlg.getByLabel("Follow-up", { exact: true })).toHaveValue("2026-12-13");
  await dlg.getByRole("button", { name: "Termin vereinbart" }).click();
  await expect(dlg.getByRole("button", { name: "Termin vereinbart" })).toBeDisabled();
  await dlg.getByLabel("Priorität", { exact: true }).selectOption("hoch");
  await expect(dlg.locator(".hist li")).toHaveText([
    "6. Dez · Status: Kontaktiert → Termin vereinbart",
    "6. Dez · Wiedervorlage auf 13. Dez",
    "6. Dez · Status: Neu → Kontaktiert",
  ]);
  const next = dlg.getByRole("textbox", { name: "Nächster Schritt" });
  await next.fill("Unterlagen schicken");
  await next.press("Tab");
  await dlg.getByRole("button", { name: "Schließen" }).click();
  await expect(dlg).toBeHidden();
  const r = row(page, "Erika Muster");
  await expect(r).toContainText("Termin vereinbart");
  await expect(r).toContainText("Hoch");
  await expect(r).toContainText("Unterlagen schicken");
  await expect(r).toContainText("13. Dez");
  await page.reload();
  await expect(row(page, "Erika Muster")).toContainText("Unterlagen schicken");
});

test("Text im Kontakt geht nicht verloren, wenn du den Dialog mit Escape schließt", async ({ page }) => {
  await seed(page, [contact("Erika Muster")]);
  let dlg = await openContact(page, "Erika Muster");
  await dlg.getByRole("textbox", { name: "Nächster Schritt" }).fill("Zurückrufen");
  await dlg.getByRole("textbox", { name: "Notizen" }).fill("kennt Bernd");
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await page.reload();
  dlg = await openContact(page, "Erika Muster");
  await expect(dlg.getByRole("textbox", { name: "Nächster Schritt" })).toHaveValue("Zurückrufen");
  await expect(dlg.getByRole("textbox", { name: "Notizen" })).toHaveValue("kennt Bernd");
});

test("Fehler 1 und 2 im Kontakt: Ein Feld, in dem du gerade schreibst, überschreibt kein anderer Tab", async ({ page, context }) => {
  await seed(page, [contact("Erika Muster")]);
  const dlg = await openContact(page, "Erika Muster");
  const next = dlg.getByRole("textbox", { name: "Nächster Schritt" });
  await next.click();
  await next.pressSequentially("Angebot");

  const other = await context.newPage();
  await other.clock.setFixedTime(at(TODAY));
  await openNpl(other);
  const dlg2 = await openContact(other, "Erika Muster");
  await dlg2.getByLabel("Priorität", { exact: true }).selectOption("hoch");

  // der erste Tab sieht die fremde Änderung, behält aber Fokus und Entwurf
  await expect(dlg.getByLabel("Priorität", { exact: true })).toHaveValue("hoch");
  await expect(next).toBeFocused();
  await expect(next).toHaveValue("Angebot");
  await next.press("Enter");
  await page.reload();
  const again = await openContact(page, "Erika Muster");
  await expect(again.getByRole("textbox", { name: "Nächster Schritt" })).toHaveValue("Angebot");
  await expect(again.getByLabel("Priorität", { exact: true })).toHaveValue("hoch");
  await other.close();
});

test("Vorschläge, Suche, Filter und Kanban", async ({ page }) => {
  await seed(page, [
    contact("Anna Alt", { priority: "niedrig", createdAt: 1 }),
    contact("Carla Chef", { priority: "hoch", followUp: "2026-12-01", job: "Zahnärztin", createdAt: 2 }),
    contact("Emil Eck", { status: "termin", maxStage: 3, topPartner: true, createdAt: 3 }),
    contact("Nina Nein", { status: "nein", maxStage: 1, createdAt: 4 }),
  ]);
  const chips = page.locator(".chips button");
  await expect(chips.first()).toHaveText("Carla Chef· überfällig");
  await expect(chips.filter({ hasText: "Nina Nein" })).toHaveCount(0);
  await expect(kpi(page, "Follow-ups fällig").locator(".vl")).toHaveText("1");
  await expect(kpi(page, "Top 25 Vertriebspartner").locator(".vl")).toHaveText("1 / 25");

  await page.getByRole("textbox", { name: "Kontakte durchsuchen" }).fill("zahn");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText("1 von 4 sichtbar")).toBeVisible();
  await page.getByRole("button", { name: "Zurücksetzen" }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Zurücksetzen" })).toBeDisabled();

  await page.getByLabel("Schnellfilter").selectOption("od");
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Carla Chef")).toHaveCount(1);
  await page.getByLabel("Schnellfilter").selectOption("");
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("nein");
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Zurücksetzen" }).click();

  await page.getByRole("button", { name: "Kanban" }).click();
  await expect(page.getByRole("group", { name: "Termin: 1 Kontakt" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Kein Interesse: 1 Kontakt" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Neu: 2 Kontakte" })).toBeVisible();
  await page.getByRole("group", { name: "Termin: 1 Kontakt" }).getByRole("button").click();
  await expect(page.getByRole("dialog", { name: "Emil Eck" })).toBeVisible();
  await page.keyboard.press("Escape");
  // die Ansicht bleibt beim Seitenwechsel erhalten
  await page.getByRole("link", { name: "Dashboard" }).click();
  await page.getByRole("link", { name: "NPL" }).click();
  await expect(page.getByRole("button", { name: "Kanban" })).toHaveAttribute("aria-pressed", "true");
});

test("Telefonbuch importieren: Vorschau, Dubletten, Übernahme", async ({ page }) => {
  await seed(page, [contact("Erika Muster")]);
  await page.getByRole("button", { name: "Importieren" }).click();
  let dlg = page.getByRole("dialog", { name: "Kontakte importieren" });
  await dlg.getByRole("button", { name: "Prüfen" }).click();
  await expect(dlg.getByText("Wähl zuerst eine Datei oder füg Namen ein.")).toBeVisible();
  await dlg.getByRole("textbox", { name: /Namen einfügen/ }).fill("Erika Muster\nZora Zahn\n- Anton Amsel\nZora Zahn\n");
  await dlg.getByRole("button", { name: "Prüfen" }).click();
  await expect(dlg.getByText("3 Namen aus der Eingabe gelesen")).toBeVisible();
  await expect(dlg.getByText("2 neu, 1 schon vorhanden (werden übersprungen)")).toBeVisible();
  await dlg.getByRole("button", { name: "2 Kontakte übernehmen" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("2 Kontakte übernommen. Nächster Schritt: Potenzial zuordnen.");
  await expect(rows(page)).toHaveCount(3);

  await page.getByRole("button", { name: "Importieren" }).click();
  dlg = page.getByRole("dialog", { name: "Kontakte importieren" });
  const vcf = [
    "BEGIN:VCARD", "VERSION:3.0", "N:Kranz;Paula;;;", "FN:Paula Kranz", "TEL;TYPE=CELL:+49 170 1111111", "END:VCARD",
    "BEGIN:VCARD", "VERSION:2.1", "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=B6rg;;;", "TEL;CELL:0170 2222222", "END:VCARD",
    "BEGIN:VCARD", "VERSION:3.0", "N:Zahn;Zora;;;", "END:VCARD",
  ].join("\r\n");
  await dlg.getByLabel("Datei wählen").setInputFiles({ name: "kontakte.vcf", mimeType: "text/vcard", buffer: Buffer.from(vcf) });
  await expect(dlg.getByText("3 Namen aus kontakte.vcf gelesen")).toBeVisible();
  await expect(dlg.getByText("Jörg Müller", { exact: true })).toBeVisible();
  await dlg.getByRole("button", { name: "2 Kontakte übernehmen" }).click();
  await showColumns(page, "Kontaktmöglichkeit");
  await expect(row(page, "Paula Kranz")).toContainText("+49 170 1111111");
  await expect(row(page, "Jörg Müller")).toContainText("0170 2222222");
  await expect(rows(page)).toHaveCount(5);
});

test("Löschen fragt nach und lässt sich abbrechen", async ({ page }) => {
  await seed(page, [contact("Erika Muster", { createdAt: 1 }), contact("Bernd Bau", { createdAt: 2 })]);
  let dlg = await openContact(page, "Erika Muster");
  await dlg.getByRole("button", { name: "Kontakt löschen" }).click();
  await expect(dlg.getByText("„Erika Muster“ endgültig löschen?")).toBeVisible();
  await dlg.getByRole("button", { name: "Abbrechen" }).click();
  await expect(dlg.getByRole("button", { name: "Kontakt löschen" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rows(page)).toHaveCount(2);

  dlg = await openContact(page, "Erika Muster");
  await dlg.getByRole("button", { name: "Kontakt löschen" }).click();
  await dlg.getByRole("button", { name: "Ja, löschen" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("„Erika Muster“ wurde gelöscht.");
  await expect(rows(page)).toHaveCount(1);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Bernd Bau")).toHaveCount(1);
});

test("Lange Listen: 25 Zeilen je Seite in der Kompakt-, 100 in der Expertenansicht", async ({ page }) => {
  const many = Array.from({ length: 130 }, (_, i) => contact(`Kontakt ${String(i + 1).padStart(3, "0")}`, { createdAt: i + 1 }));
  await seed(page, many);
  await expect(rows(page)).toHaveCount(25);
  await page.getByRole("button", { name: "Weitere 25 anzeigen" }).click();
  await expect(rows(page)).toHaveCount(50);
  await page.getByRole("switch", { name: "Expertenansicht" }).click();
  await expect(rows(page)).toHaveCount(100);
  await page.getByRole("button", { name: "Weitere 30 anzeigen" }).click();
  await expect(rows(page)).toHaveCount(130);
  await page.getByRole("textbox", { name: "Kontakte durchsuchen" }).fill("Kontakt 12");
  await expect(rows(page)).toHaveCount(10);
  await page.getByRole("textbox", { name: "Kontakte durchsuchen" }).fill("");
  await expect(rows(page)).toHaveCount(100);
});

test("Pipeline filtert nach Stufe, Spaltenwahl bleibt, Schnellaktionen tragen ein", async ({ page }) => {
  await seed(page, [
    contact("Anna Alt", { createdAt: 1 }),
    contact("Bea Berg", { createdAt: 2 }),
    contact("Emil Eck", { status: "termin", maxStage: 3, createdAt: 3 }),
    contact("Nina Nein", { status: "nein", maxStage: 1, createdAt: 4 }),
  ]);
  const pipe = page.getByRole("group", { name: /^Kontakte je Stufe/ });
  const neu = pipe.getByRole("button", { name: /Neu/ });
  await expect(neu).toHaveText("2Neu");
  await expect(pipe.getByRole("button", { name: /Termin/ })).toHaveText("1Termin");
  // Eine leere Stufe lässt sich nicht wählen; die Zahl steht trotzdem da.
  await expect(pipe.getByRole("button", { name: /Beratung/ })).toBeDisabled();
  await neu.click();
  await expect(neu).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Filter Stufe Neu entfernen" })).toBeVisible();
  await neu.click();
  await expect(rows(page)).toHaveCount(4);

  // Standardspalten: wen, was, wann. Weitere Spalten bleiben nach dem Neuladen.
  await expect(page.locator("table.npl thead th")).toHaveText(["Name", "Status", "Priorität", "Nächster Schritt", "Wiedervorlage", "Schnellaktionen"]);
  await showColumns(page, "Dringlichkeit", "Letzter Kontakt");
  await page.reload();
  await expect(page.locator("table.npl thead th")).toHaveText([
    "Name", "Status", "Priorität", "Nächster Schritt", "Wiedervorlage", "Dringlichkeit", "Letzter Kontakt", "Schnellaktionen",
  ]);

  // Vorschlag für den nächsten Schritt, als Vorschlag gekennzeichnet.
  await expect(row(page, "Anna Alt")).toContainText("Erstkontakt aufnehmen");
  await row(page, "Anna Alt").getByRole("button", { name: "Anna Alt: heute kontaktiert" }).click();
  await expect(page.getByRole("status")).toHaveText("„Anna Alt“: heute kontaktiert.");
  await expect(row(page, "Anna Alt")).toContainText("Kontaktiert");
  await row(page, "Bea Berg").getByRole("button", { name: "Bea Berg: in 7 Tagen wieder vorlegen" }).click();
  await expect(page.getByRole("status")).toHaveText("„Bea Berg“: Wiedervorlage am 13. Dez.");
  await expect(row(page, "Bea Berg")).toContainText("13. Dez");
});

test("Handy: Liste, Kanban und Kontakt sind mit dem Daumen bedienbar", async ({ page, isMobile }) => {
  test.skip(!isMobile, "nur auf dem Handy");
  await seed(page, [
    contact("Al", { priority: "hoch", topClient: true, createdAt: 1 }),
    contact("Bea Berg", { followUp: "2026-12-01", createdAt: 2 }),
  ]);
  const tooSmall = () =>
    page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary")) {
        if (el.closest(".sr-only") || el.closest("dialog:not([open])")) continue;
        const target = el.closest("label") ?? el;
        const r = target.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.height < 44 || r.width < 44) out.push(`${el.tagName.toLowerCase()} „${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}“ ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    });
  expect(await tooSmall()).toEqual([]);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Kanban" }).click();
  expect(await tooSmall()).toEqual([]);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  await page.getByRole("group", { name: "Neu: 2 Kontakte" }).getByRole("button", { name: /^Al/ }).click();
  const dlg = page.getByRole("dialog", { name: "Al" });
  await expect(dlg).toBeVisible();
  await dlg.getByText("Zusatzfelder (Alter, Beruf, Einkommen)").click();
  expect(await tooSmall()).toEqual([]);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
});

test("Spalten, mögliche Doppelte und CSV-Export der Namensliste", async ({ page }) => {
  await seed(page, [
    contact("Erika Muster", { reach: "0171 2345678", createdAt: 1 }),
    contact("Erika Muster-Lange", { reach: "+49 171 2345678", createdAt: 2 }),
    contact("Bernd Bau", { reach: "@bernd.bau", createdAt: 3 }),
  ]);
  await expect(page.locator("table.npl thead th")).toHaveText(["Name", "Status", "Priorität", "Nächster Schritt", "Wiedervorlage", "Schnellaktionen"]);
  await expect(row(page, "Erika Muster")).toContainText("doppelt?");
  await expect(row(page, "Bernd Bau")).not.toContainText("doppelt?");
  await page.getByLabel("Schnellfilter").selectOption("dup");
  await expect(rows(page)).toHaveCount(2);
  const dlg = await openContact(page, "Erika Muster");
  await dlg.getByRole("button", { name: "Erika Muster-Lange öffnen" }).click();
  await expect(page.getByRole("dialog", { name: "Erika Muster-Lange" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Schnellfilter").selectOption("");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV-Export" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("namensliste-2026-12-06.csv");
  const text = await new Promise<string>((resolve, reject) => {
    void file.createReadStream().then((s) => {
      const parts: Buffer[] = [];
      s.on("data", (b: Buffer) => parts.push(b));
      s.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
      s.on("error", reject);
    });
  });
  const lines = text.replace(/^﻿/, "").split("\r\n");
  expect(lines[0]).toBe("Name;Kontaktmöglichkeit;Potenzial;Priorität;Status;Nächste Aktion;Follow-up;Letzter Kontakt;Kontaktnähe;Kontaktstopp;Notiz");
  expect(lines).toHaveLength(4);
  // Eine Telefonnummer mit + wird nicht zur Excel-Formel.
  expect(lines.find((l) => l.startsWith("Erika Muster-Lange"))).toContain(";'+49 171 2345678;");
  await expect(page.getByRole("status")).toHaveText("3 Kontakte als CSV gespeichert.");
});

test("Kontaktstopp: nicht mehr ansprechen, Daten bleiben", async ({ page }) => {
  await seed(page, [
    contact("Carla Chef", { priority: "hoch", followUp: "2026-12-01", status: "kontaktiert", maxStage: 1, createdAt: 1 }),
    contact("Anna Alt", { createdAt: 2 }),
  ]);
  await expect(page.locator(".chips button").first()).toContainText("Carla Chef");
  await expect(kpi(page, "Follow-ups fällig").locator(".vl")).toHaveText("1");
  const dlg = await openContact(page, "Carla Chef");
  await dlg.getByRole("checkbox", { name: "Kontaktstopp" }).check();
  await expect(dlg).toContainText("Seit 6. Dez: nicht mehr ansprechen.");
  await expect(dlg.getByRole("button", { name: "Heute kontaktiert" })).toBeDisabled();
  await expect(dlg.getByLabel("Follow-up", { exact: true })).toHaveValue("");
  await expect(dlg.locator(".hist li").first()).toHaveText("6. Dez · Kontaktstopp gesetzt");
  await page.keyboard.press("Escape");
  await expect(page.locator(".chips button").filter({ hasText: "Carla Chef" })).toHaveCount(0);
  await expect(kpi(page, "Follow-ups fällig").locator(".vl")).toHaveText("0");
  await expect(row(page, "Carla Chef")).toContainText("Kontaktstopp");
  await page.getByLabel("Schnellfilter").selectOption("stop");
  await expect(rows(page)).toHaveCount(1);
  await page.reload();
  await page.getByLabel("Schnellfilter").selectOption("stop");
  await expect(row(page, "Carla Chef")).toHaveCount(1);
  // Aufheben geht jederzeit.
  const again = await openContact(page, "Carla Chef");
  await again.getByRole("checkbox", { name: "Kontaktstopp" }).uncheck();
  await expect(again.getByRole("button", { name: "Heute kontaktiert" })).toBeEnabled();
  await expect(again.locator(".hist li").first()).toHaveText("6. Dez · Kontaktstopp aufgehoben");
});

test("Automatische Priorität folgt Potenzial und Nähe, bis du selbst wählst", async ({ page }) => {
  await seed(page, [contact("Erika Muster")]);
  const dlg = await openContact(page, "Erika Muster");
  await expect(dlg.getByLabel("Priorität", { exact: true })).toHaveValue("mittel");
  await dlg.getByLabel("Potenzial", { exact: true }).selectOption("vp");
  await dlg.getByLabel("Kontaktnähe", { exact: true }).selectOption("A");
  await expect(dlg.getByLabel("Priorität", { exact: true })).toHaveValue("hoch");
  await expect(dlg.locator(".auto-prio")).toHaveText("Passt zum Vorschlag (Vertriebspartner, Nähe A).");
  await dlg.getByLabel("Priorität", { exact: true }).selectOption("niedrig");
  await dlg.getByLabel("Kontaktnähe", { exact: true }).selectOption("C");
  // Deine eigene Wahl bleibt; der Vorschlag steht daneben.
  await expect(dlg.getByLabel("Priorität", { exact: true })).toHaveValue("niedrig");
  await expect(dlg.locator(".auto-prio")).toContainText("Vorschlag: Mittel (Vertriebspartner, Nähe C).");
  await dlg.locator(".auto-prio").getByRole("button", { name: "Übernehmen" }).click();
  await expect(dlg.getByLabel("Priorität", { exact: true })).toHaveValue("mittel");
});

test("Wiedervorlage-Vorschlag mit Begründung lässt sich übernehmen", async ({ page }) => {
  await seed(page, [contact("Erika Muster", { status: "kontaktiert", maxStage: 1, priority: "mittel" })]);
  const dlg = await openContact(page, "Erika Muster");
  const box = dlg.locator(".fu-suggest");
  await expect(box).toContainText("Vorschlag: 9. Dez (in 3 Tagen).");
  await box.getByRole("button", { name: "Übernehmen" }).click();
  await expect(dlg.getByLabel("Follow-up", { exact: true })).toHaveValue("2026-12-09");
  await expect(box.getByRole("button", { name: "Übernommen" })).toBeDisabled();
});

test("Adressen öffnen Kontakt und Schnellerfassung direkt", async ({ page }) => {
  await seed(page, [contact("Erika Muster")]);
  await page.goto("/cockpit/npl?c=erika-muster");
  await expect(page.getByRole("dialog", { name: "Erika Muster" })).toBeVisible();
  // Der Parameter verschwindet, damit Neuladen den Dialog nicht wieder öffnet.
  await expect(page).toHaveURL(/\/cockpit\/npl$/);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Erika Muster" })).toHaveCount(0);

  await page.goto("/cockpit/npl?neu=1");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toBeFocused();
  await expect(page).toHaveURL(/\/cockpit\/npl$/);
});
