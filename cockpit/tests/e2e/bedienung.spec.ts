import type { Page } from "@playwright/test";
import { asPlan, expect, expertView, plus, switchPlan, test } from "./fixtures";
import { seed } from "./seed";

/**
 * Bedienung und Gestaltung: Farbwelten, Dashboard anpassen, Einrichtung mit
 * Vorlage, Tastenkürzel, Berichte, Tarifseite und eigenes Branding.
 */

const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
/** 1 × 1 Pixel, PNG */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

test("FREE: Zwei Farbwelten zum Wählen, die übrigen als Vorschau mit Weg zum Tarif", async ({ page }) => {
  await asPlan(page, "free");
  await page.goto("/cockpit/einstellungen");
  const pal = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(pal("Farbwelt Signature")).toHaveAttribute("aria-pressed", "true");
  await expect(pal("Farbwelt Minimal")).toBeVisible();
  await expect(pal("Farbwelt Eigene, Vorschau, enthalten in PREMIUM")).toBeVisible();

  // Vorschau: sofort sichtbar, aber nicht gespeichert
  const gold = await cssVar(page, "--gold");
  await pal("Farbwelt Obsidian, Vorschau, enthalten in PLUS").click();
  const note = page.getByRole("status").filter({ hasText: "Vorschau: Obsidian." });
  await expect(note).toContainText("So sieht dein Cockpit damit aus. Gespeichert wird sie mit PLUS.");
  await expect(note.getByRole("link", { name: "Tarife ansehen" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus");
  await expect.poll(() => cssVar(page, "--gold")).not.toBe(gold);
  await note.getByRole("button", { name: "Vorschau beenden" }).click();
  await expect(note).toHaveCount(0);
  await expect.poll(() => cssVar(page, "--gold")).toBe(gold);

  await pal("Farbwelt Eigene, Vorschau, enthalten in PREMIUM").click();
  await expect(page.getByRole("status").getByRole("link", { name: "Tarife ansehen" })).toHaveAttribute("href", "/cockpit/tarif?plan=premium&f=themes.custom");
  await page.reload();
  await expect(pal("Farbwelt Signature")).toHaveAttribute("aria-pressed", "true");

  // Eine freie Farbwelt wird gespeichert
  await pal("Farbwelt Minimal").click();
  await expect(pal("Farbwelt Minimal")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(pal("Farbwelt Minimal")).toHaveAttribute("aria-pressed", "true");

  // Die eigene Akzentfarbe ist ein ruhiger Hinweis, kein Pop-up
  const accent = page.locator(".locked.compact", { hasText: "Eigene Akzentfarbe" });
  await expect(accent.getByRole("link", { name: "Ansehen" })).toHaveAttribute("href", "/cockpit/tarif?plan=premium&f=themes.custom");
});

test("PREMIUM: Eigene Farbwelt, Akzentfarbe, Schriftgröße und Dichte gelten sofort und bleiben", async ({ page }) => {
  await asPlan(page, "premium");
  await page.goto("/cockpit/einstellungen");
  const own = page.getByRole("button", { name: "Farbwelt Eigene", exact: true });
  await own.click();
  await expect(own).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Ergebnis (Akzent)")).toBeVisible();
  const tone = page.getByRole("group", { name: "Grundton" });
  await tone.getByRole("button", { name: "Kühl" }).click();
  await expect(tone.getByRole("button", { name: "Kühl" })).toHaveAttribute("aria-pressed", "true");

  const gold = await cssVar(page, "--gold");
  const blue = page.getByRole("button", { name: "Akzent #1F78B4" });
  await blue.click();
  await expect(blue).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => cssVar(page, "--gold")).not.toBe(gold);

  await page.getByRole("group", { name: "Dichte" }).getByRole("button", { name: "Kompakt" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  const fs = await cssVar(page, "--fs");
  await page.getByRole("group", { name: "Schriftgröße" }).getByRole("button", { name: "Groß", exact: true }).click();
  await expect.poll(() => cssVar(page, "--fs")).not.toBe(fs);

  await page.reload();
  await expect(own).toHaveAttribute("aria-pressed", "true");
  await expect(blue).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  await expect(page.getByRole("group", { name: "Schriftgröße" }).getByRole("button", { name: "Groß", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("PLUS: Kacheln verschieben und ausblenden, Kennzahlen abwählen; nach Downgrade bleibt die Anordnung", async ({ page, isMobile }) => {
  await asPlan(page, "plus");
  await expertView(page);
  await page.goto("/cockpit");
  const tiles = page.locator(".tiles > .slot");
  await expect(tiles.nth(0)).toHaveAttribute("data-tile", "lage");
  await expect(tiles.nth(1)).toHaveAttribute("data-tile", "chain");
  await expect(tiles.nth(6)).toHaveAttribute("data-tile", "briefing");
  await expect(tiles.nth(7)).toHaveAttribute("data-tile", "kpis");

  await page.getByRole("button", { name: "Anpassen", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Dashboard anpassen" });
  await dlg.getByRole("button", { name: "Leistung nach oben" }).click();
  await expect(dlg.getByRole("button", { name: /^Leistung verschieben, Position 7 von 17\./ })).toBeVisible();
  if (!isMobile) {
    // Ohne Ziehen: Pfeiltaste am Griff
    await dlg.getByRole("button", { name: /^Ergebnisse verschieben, Position 11 von 17\./ }).press("ArrowUp");
    await expect(dlg.getByRole("button", { name: /^Ergebnisse verschieben, Position 10 von 17\./ })).toBeFocused();
  }
  await dlg.getByRole("checkbox", { name: /^Tagesbriefing/ }).uncheck();
  await dlg.getByRole("checkbox", { name: "Woche", exact: true }).uncheck();
  // PREMIUM-Kacheln sind sichtbar markiert und nicht wählbar; Detailkacheln tragen „Experte“.
  await expect(dlg.getByRole("checkbox", { name: /^Zielprognose/ })).toBeDisabled();
  // Das Schild „Experte“ ist ein kleines Etikett, kein gestreckter Balken.
  const tag = dlg.getByText("Experte", { exact: true }).first();
  await expect(tag).toBeVisible();
  expect((await tag.boundingBox())!.width).toBeLessThan(100);
  await dlg.getByRole("button", { name: "Schließen" }).click();

  const check = async () => {
    await expect(tiles.nth(6)).toHaveAttribute("data-tile", "kpis");
    await expect(page.locator('[data-tile="briefing"]')).toHaveCount(0);
    await expect(page.locator('[data-tile="kpis"] .kpi .lb')).toHaveText(["Tagesperformance", "Monat", "Erfolgsserie", "Bestleistung"]);
  };
  await check();
  if (!isMobile) await expect(tiles.nth(8)).toHaveAttribute("data-tile", "results");
  await page.reload();
  await check();

  // Downgrade: Anordnung bleibt, nur das Anpassen ruht
  await switchPlan(page, "FREE");
  await page.goto("/cockpit");
  await expect(tiles.nth(6)).toHaveAttribute("data-tile", "kpis");
  await expect(page.locator(".upsell-line")).toContainText("Scores, Zielprognose, Rekorde und Vergleiche sind in PLUS und PREMIUM enthalten.");
  await page.getByRole("button", { name: "Anpassen", exact: true }).click();
  const locked = dlg.getByRole("group", { name: "Dashboard anpassen: in PLUS enthalten" });
  await expect(locked.getByRole("link", { name: "Mit PLUS freischalten" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus&f=dashboard.customize");
  await page.keyboard.press("Escape");

  // Zurück zu PLUS und zurücksetzen
  await switchPlan(page, "PLUS");
  await page.goto("/cockpit");
  await page.getByRole("button", { name: "Anpassen", exact: true }).click();
  await dlg.getByRole("button", { name: "Zurücksetzen" }).click();
  await dlg.getByRole("button", { name: "Schließen" }).click();
  await expect(tiles.nth(6)).toHaveAttribute("data-tile", "briefing");
  await expect(page.locator('[data-tile="kpis"] .kpi .lb')).toHaveText(["Tagesperformance", "Woche", "Monat", "Erfolgsserie", "Bestleistung"]);
});

test("Einrichtung: Vorlage mit Vorschau, Farbwelt, fertig; Aufgaben, Ziele und Kacheln sind übernommen", async ({ page }) => {
  await asPlan(page, "free");
  await page.goto("/cockpit");
  const onb = page.getByRole("region", { name: "Richte dein Cockpit in drei kurzen Schritten ein" });
  const step = (name: string) => onb.getByRole("list", { name: "Schritte" }).getByRole("listitem").filter({ hasText: name });
  await expect(step("Tätigkeit")).toHaveAttribute("aria-current", "step");

  await onb.getByRole("group", { name: "Vorlagen" }).getByRole("button", { name: /^Vertriebler/ }).click();
  const pv = onb.getByRole("group", { name: "Vorschau: Vertriebler" });
  await expect(pv.getByRole("listitem")).toHaveText(["Calls · 25 pro Tag", "Online-Akquise · 10 pro Tag", "CRM gepflegt", "Sport", "Tagesabschluss & Reflexion"]);
  await expect(pv.getByRole("checkbox", { name: "Monatsziele vorschlagen: 20 Termine, 6 Mandanten, 12.000 €" })).toBeChecked();
  await expect(pv.getByRole("checkbox", { name: /^Dashboard passend anordnen/ })).toBeChecked();
  await pv.getByRole("button", { name: "Vorlage übernehmen" }).click();

  await expect(step("Aussehen")).toHaveAttribute("aria-current", "step");
  const quick = onb.getByRole("group", { name: "Farbwelt" });
  await expect(quick.getByRole("button", { name: "Obsidian · PLUS" })).toBeDisabled();
  await quick.getByRole("button", { name: "Minimal", exact: true }).click();
  await expect(quick.getByRole("button", { name: "Minimal", exact: true })).toHaveAttribute("aria-pressed", "true");
  await onb.getByRole("button", { name: "Weiter" }).click();
  await expect(onb).toContainText("Strg K öffnet die Befehlspalette, ? zeigt alle Kürzel.");
  await onb.getByRole("button", { name: "Fertig" }).click();
  await expect(onb).toHaveCount(0);

  // Kacheln der Vorlage: kompakt erst Lage und Zusammenhänge, ohne Hinweis auf Gesperrtes.
  const tiles = page.locator(".tiles > .slot");
  await expect(tiles).toHaveCount(5);
  for (const [i, id] of ["lage", "chain", "insights", "followups", "trend"].entries()) await expect(tiles.nth(i)).toHaveAttribute("data-tile", id);
  await expect(page.locator(".upsell-line")).toHaveCount(0);
  // In der Expertenansicht kommen die Detailkacheln dazu; was der Tarif nicht enthält, steht ruhig darunter.
  await page.getByRole("switch", { name: "Expertenansicht" }).click();
  await expect(tiles).toHaveCount(9);
  for (const [i, id] of ["lage", "chain", "insights", "followups", "trend", "kpis", "activity", "results", "targets"].entries()) await expect(tiles.nth(i)).toHaveAttribute("data-tile", id);
  await expect(page.locator(".upsell-line")).toContainText("Tagesbriefing, Scores, Zielprognose sind in PLUS und PREMIUM enthalten.");
  await page.reload();
  await expect(onb).toHaveCount(0);

  await page.goto("/cockpit/tag");
  await expect(plus(page, "Calls")).toBeVisible();
  await expect(page.locator(".trow", { hasText: "CRM gepflegt" })).toBeVisible();
  await page.goto("/cockpit/ziele");
  await expect(page.locator("details.gedit summary")).toContainText("20 Termine · 6 Mandanten · 12.000 € Umsatz");
  await page.locator("details.gedit").getByText("Ziele bearbeiten").click();
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Termine" })).toHaveValue("20");
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Umsatz (€)" })).toHaveValue("12000");
});

test("Einrichtung lässt sich überspringen und kommt nicht wieder", async ({ page }) => {
  await page.goto("/cockpit");
  const onb = page.getByRole("region", { name: "Richte dein Cockpit in drei kurzen Schritten ein" });
  await onb.getByRole("button", { name: "Überspringen" }).click();
  await expect(onb).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".tiles > .slot").first()).toBeVisible();
  await expect(onb).toHaveCount(0);
});

test("Tastenkürzel: Hilfe, Springen, neuer Kontakt; nicht beim Tippen und nicht ausgeschaltet", async ({ page, isMobile }) => {
  test.skip(isMobile, "Tastatur nur am Rechner");
  await page.goto("/cockpit");
  await expect(page.locator(".tiles > .slot").first()).toBeVisible();
  const help = page.getByRole("dialog", { name: "Tastenkürzel" });
  await page.keyboard.press("?");
  await expect(help).toContainText("Gehe zu: Namensliste");
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);

  await page.keyboard.press("g");
  await page.keyboard.press("z");
  await expect(page).toHaveURL(/\/cockpit\/ziele$/);
  await page.keyboard.press("g");
  await page.keyboard.press("a");
  await expect(page).toHaveURL(/\/cockpit\/auswertung$/);

  await page.keyboard.press("n");
  await expect(page).toHaveURL(/\/cockpit\/npl$/);
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toBeFocused();
  // Im Feld ist „g“ ein Buchstabe, kein Kürzel
  await page.keyboard.type("gz");
  await expect(name).toHaveValue("gz");
  await expect(page).toHaveURL(/\/cockpit\/npl$/);
  await name.fill("");
  await name.blur();

  await page.emulateMedia({ colorScheme: "light" });
  await page.keyboard.press("Shift+D");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const palette = page.getByRole("dialog", { name: "Befehlspalette" });
  await page.keyboard.press("/");
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);

  // Ausgeschaltet: nur Strg K bleibt
  await page.goto("/cockpit/einstellungen#extras");
  await page.getByRole("checkbox", { name: "Tastenkürzel verwenden" }).uncheck();
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("?");
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  await page.keyboard.press("Control+k");
  await expect(palette).toBeVisible();
  await expect(help).toHaveCount(0);
  await expect(page).toHaveURL(/\/cockpit\/einstellungen/);
});

test("Berichte: Briefing, Woche und Monat, CSV-Export und Druck als PDF", async ({ page }) => {
  await asPlan(page, "premium");
  await page.addInitScript(() => {
    const w = window as unknown as { printed: number; print: () => void };
    w.printed = 0;
    w.print = () => { w.printed += 1; };
  });
  await seed(page, "/cockpit/berichte", {
    days: {
      "2026-12-01": { counts: { online: 10, calls: 5 }, appointments: { online: 2 } },
      "2026-12-03": { counts: { offline: 4 }, clients: 1, revenue: 2500 },
    },
    goals: { "2026-12": { appointments: 0, clients: 8, partners: 0, revenue: 0 } },
  });

  // Tagesbriefing: kleine Tempi mit einer Stelle, nicht „0 pro Tag“
  const goals = region(page, "Offene Ziele");
  await expect(goals.getByRole("listitem")).toHaveText(["Mandanten: 1 von 80,3 pro Tag nötig"]);

  const rep = page.getByRole("article", { name: "Wochenbericht KW 49" });
  await expect(page.locator(".rp-bar")).toContainText("30. Nov – 6. Dez");
  await expect(rep.locator(".rp-lines > div").filter({ hasText: "Online" })).toContainText("10 statt 0");
  await expect(rep.getByRole("heading", { name: "Stärken" })).toBeVisible();
  await expect(rep).toContainText("Mandanten: 1 von 8, Hochrechnung 5 (hinter Plan)");

  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV exportieren" }).click()]);
  expect(dl.suggestedFilename()).toBe("cockpit-woche-2026-11-30.csv");
  const csv = (await (await import("node:fs/promises")).readFile(await dl.path())).toString("utf8").replace(/^﻿/, "").split("\r\n").filter(Boolean);
  expect(csv[0]).toBe("Datum;Tagesleistung %;Online;Offline;TTV;Calls;Termine;Mandanten;Vertriebspartner;Umsatz €;Ruhetag");
  expect(csv).toHaveLength(8);
  expect(csv[2]).toMatch(/^2026-12-01;\d*;10;0;0;5;2;0;0;0;$/);
  expect(csv[4]).toMatch(/^2026-12-03;\d*;0;4;0;0;0;1;0;2500;$/);
  await expect(page.getByRole("status").filter({ hasText: "CSV gespeichert." })).toBeVisible();

  await page.getByRole("button", { name: "Als PDF speichern" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

  await page.getByRole("group", { name: "Bericht" }).getByRole("button", { name: "Monatsbericht" }).click();
  await expect(page.getByRole("article", { name: "Monatsbericht Dezember 2026" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nächster Zeitraum" })).toBeDisabled();
  await page.getByRole("button", { name: "Vorheriger Zeitraum" }).click();
  await expect(page.getByRole("article", { name: "Monatsbericht November 2026" })).toBeVisible();
  await expect(page.locator(".rp-bar")).toContainText("1. Nov – 30. Nov");
  await page.getByRole("button", { name: "Nächster Zeitraum" }).click();
  await expect(page.getByRole("article", { name: "Monatsbericht Dezember 2026" })).toBeVisible();
});

test("FREE: Berichte bleiben nutzbar; PDF, Briefing und Analysen zeigen ruhig, wo sie enthalten sind", async ({ page }) => {
  await asPlan(page, "free");
  await page.goto("/cockpit/berichte");
  await expect(page.getByRole("group", { name: "Tagesbriefing: in PLUS enthalten" })).toBeVisible();
  await expect(page.getByRole("link", { name: "PDF mit PLUS" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus&f=reports.pdf");
  await expect(page.getByRole("button", { name: "Als PDF speichern" })).toHaveCount(0);
  const deep = page.locator(".locked.compact", { hasText: "Stärken, Schwächen, Potenzial" });
  await expect(deep.getByRole("link", { name: "Ansehen" })).toHaveAttribute("href", "/cockpit/tarif?plan=premium&f=insights.advanced");

  // 30 Tage Verlauf: zurückblättern bis zur Grenze, ältere Einträge bleiben gespeichert
  const back = page.getByRole("button", { name: "Vorheriger Zeitraum" });
  for (let i = 0; i < 4; i++) await back.click();
  await expect(page.locator(".rp-bar")).toContainText("2. Nov – 8. Nov");
  await expect(back).toBeDisabled();
  await expect(page.getByText("Dein Tarif zeigt Berichte ab 7. Nov. Ältere Einträge bleiben gespeichert.")).toBeVisible();
});

test("Tarifseite: Preise inklusive Umsatzsteuer, gewünschter Tarif vorn, Wechsel im Testmodus", async ({ page }) => {
  await asPlan(page, "free");
  await page.goto("/cockpit/tarif?plan=premium&f=goal.simulator");
  const plan = (name: string) => region(page, name);
  await expect(page.getByRole("status").filter({ hasText: "Zielrechner ist in PREMIUM enthalten" }))
    .toContainText("Zielrechner ist in PREMIUM enthalten: Rechnet dein Umsatzziel in Kontakte, Gespräche und Termine pro Tag um.");
  await expect(plan("PREMIUM")).toContainText("Passt zu deiner Auswahl");
  await expect(plan("PLUS")).not.toContainText("Beliebt");
  await expect(plan("FREE")).toContainText("Dein Tarif");

  await expect(plan("FREE").locator(".plan-price")).toContainText("0 €für immer");
  await expect(plan("PLUS").locator(".plan-price")).toContainText("14,90 €pro Monat");
  await expect(plan("PREMIUM").locator(".plan-price")).toContainText("29,90 €pro Monat");
  await expect(plan("FREE").locator(".plan-l li")).toHaveText(["10 Aufgaben", "30 Kontakte", "30 Tage Verlauf", "2 Farbwelten"]);
  await expect(plan("PREMIUM").locator(".plan-l li")).toHaveText(["Aufgaben: unbegrenzt", "Kontakte: unbegrenzt", "Tage Verlauf: unbegrenzt", "Alle Farbwelten plus eigene"]);

  await page.getByRole("group", { name: "Abrechnung" }).getByRole("button", { name: /^Jährlich/ }).click();
  await expect(plan("PLUS").locator(".plan-price")).toContainText("149 €pro Jahr");
  await expect(plan("PLUS")).toContainText("entspricht 12,42 € im Monat");
  await expect(plan("PREMIUM")).toContainText("entspricht 24,92 € im Monat");
  await expect(page.getByText("Preise inklusive gesetzlicher Umsatzsteuer.", { exact: false })).toBeVisible();

  const sim = page.getByRole("row").filter({ hasText: "Zielrechner" }).getByRole("cell");
  await expect(sim.nth(1)).toHaveAttribute("aria-label", "nicht enthalten");
  await expect(sim.nth(2)).toHaveAttribute("aria-label", "nicht enthalten");
  await expect(sim.nth(3)).toHaveAttribute("aria-label", "enthalten");

  // Testmodus: Wechsel ohne Zahlung, deutlich so beschriftet
  await plan("PLUS").getByRole("button", { name: "PLUS simulieren" }).click();
  await expect(page.getByText("Testmodus: PLUS wird jetzt simuliert. Es wurde nichts bezahlt.")).toBeVisible();
  await expect(plan("PLUS")).toContainText("Dein Tarif");
  await expect(plan("FREE")).toContainText(
    "Danach nicht mehr enthalten: Erweitertes Dashboard, Dashboard anpassen, Erweiterte Analyse, Kanban-Ansicht und 4 weitere. Deine Daten bleiben erhalten.",
  );
  // Noch nicht gebaut: angekündigt, nicht als enthalten verkauft
  await expect(plan("PLUS").locator(".plan-f li.soon")).toHaveText("Geräteabgleich · in Vorbereitung");
  const sync = page.getByRole("row").filter({ hasText: "Geräteabgleich" }).getByRole("cell");
  await expect(sync.nth(2)).toHaveAttribute("aria-label", "in Vorbereitung");
  await expect(sync.nth(2)).toHaveText("folgt");
});

test("Vorabversion: alles frei, Buchen erst mit Tarifstart, keine Scheinzahlung", async ({ page }) => {
  await page.goto("/cockpit/tarif");
  await expect(page.locator(".plan-now")).toContainText("Alle Funktionen frei");
  await expect(page.locator(".plan-now")).toContainText("Es wird nichts abgebucht.");
  await expect(region(page, "PLUS")).toContainText("Beliebt");
  await expect(page.getByText("Buchbar, sobald die Tarife starten")).toHaveCount(2);
  await expect(page.locator(".plan-cta button")).toHaveCount(0);
});

test("PREMIUM: Firmenname und Logo erscheinen in Navigation und Bericht; ohne Freischaltung bleiben sie gespeichert", async ({ page, isMobile }) => {
  await asPlan(page, "premium");
  await page.goto("/cockpit/einstellungen#branding");
  const name = page.getByRole("textbox", { name: "Firmenname" });
  await name.fill("Muster Finanz GmbH");
  await name.press("Enter");
  await name.blur();

  const file = page.locator('#branding input[type="file"]');
  await file.setInputFiles({ name: "logo.gif", mimeType: "image/gif", buffer: PNG });
  await expect(page.getByText("Bitte ein Bild als PNG, JPEG, WebP oder SVG wählen.")).toBeVisible();
  await file.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Logo übernommen.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Dein Logo" })).toBeVisible();
  if (!isMobile) {
    const logo = page.locator(".rail .logo");
    await expect(logo).toContainText("Muster Finanz GmbH");
    await expect(logo).toContainText("mit Cockpit");
    await expect(logo.locator("img")).toHaveAttribute("src", /^data:image\/png;base64,/);
  }
  await page.goto("/cockpit/berichte");
  await expect(page.locator(".rp-brand")).toHaveText("Muster Finanz GmbH");
  await expect(page.locator(".rp-brand img")).toHaveAttribute("src", /^data:image\/png;base64,/);

  // Downgrade: nicht mehr gezeigt, aber gespeichert; nach dem Upgrade sofort zurück
  await switchPlan(page, "FREE");
  await page.goto("/cockpit/berichte");
  await expect(page.locator(".rp-brand")).toHaveText("Cockpit");
  await expect(page.locator(".rp-brand img")).toHaveCount(0);
  await switchPlan(page, "PREMIUM");
  await page.goto("/cockpit/berichte");
  await expect(page.locator(".rp-brand")).toHaveText("Muster Finanz GmbH");
});

test("Rechtstexte sind von jeder Seite erreichbar, am Handy über „Mehr“", async ({ page, isMobile }) => {
  await page.goto("/cockpit/tag");
  if (isMobile) await page.getByRole("button", { name: "Mehr" }).click();
  const nav = page.getByRole("navigation", { name: "Rechtliches" }).filter({ visible: true });
  await expect(nav.getByRole("link")).toHaveText(["Impressum", "Datenschutz", "AGB", "Widerruf", "Verträge hier kündigen"]);
  await expect(nav.getByRole("link", { name: "Impressum" })).toHaveAttribute("href", "https://example.test/impressum");
  await expect(nav.getByRole("link", { name: "Verträge hier kündigen" })).toHaveAttribute("href", "https://example.test/kuendigen");
  if (isMobile) await page.keyboard.press("Escape");

  await page.goto("/cockpit/tarif");
  await expect(page.locator(".plan-foot").getByRole("link", { name: "AGB" })).toHaveAttribute("href", "https://example.test/agb");
});
