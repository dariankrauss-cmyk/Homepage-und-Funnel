import type { Page } from "@playwright/test";
import { asPlan, expect, overflowPx, smallTargets, switchPlan, test } from "./fixtures";
import { seed } from "./seed";

/**
 * Widget-System des Dashboards wie auf dem Startbildschirm eines Handys:
 * Bearbeiten per Schalter oder langem Drücken, verschieben (ziehen oder
 * Pfeiltasten), Größe ändern, entfernen mit Rückgängig, hinzufügen aus der
 * Galerie, Details beim Anklicken und das eigene Widget „Sonstiges“.
 * Jede Änderung ist sofort gespeichert.
 */

const DEFAULT = ["lage", "followups", "trend", "chain", "insights", "heatmap", "misc"];
const slots = (page: Page) => page.locator(".tiles > .slot");
const ids = (page: Page) => slots(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tile));
const editSwitch = (page: Page) => page.getByRole("switch", { name: "Bearbeiten" });
const grip = (page: Page, name: string, pos: number, of: number) =>
  page.getByRole("button", { name: `${name} verschieben, Position ${pos} von ${of}. Pfeiltasten verschieben.` });

/** Dashboard ohne Einrichtungshinweis öffnen. */
async function open(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("cockpit-prefs")) localStorage.setItem("cockpit-prefs", JSON.stringify({ onboarded: true }));
  });
  await page.goto("/cockpit");
  await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
  await expect(slots(page).first()).toBeVisible();
}

/** Mitte eines Widgets auf dem Bildschirm */
async function center(page: Page, id: string) {
  const box = (await page.locator(`.slot[data-tile="${id}"]`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Langes Drücken mit dem Finger (Chromium: echte Touch-Ereignisse), optional mit Ziehen zu einem Punkt. */
async function touchHold(page: Page, from: { x: number; y: number }, ms: number, to?: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  await page.waitForTimeout(ms);
  if (to) {
    for (let i = 1; i <= 8; i++) {
      const p = { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [p] });
      await page.waitForTimeout(30);
    }
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("Schalter oben rechts: Werkzeuge erscheinen, Inhalte ruhen, Escape beendet", async ({ page }) => {
  await open(page);
  expect(await ids(page)).toEqual(DEFAULT);
  const sw = editSwitch(page);
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".w-tools")).toHaveCount(0);

  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Automatisch gespeichert")).toBeVisible();
  await expect(grip(page, "Lagebild", 1, 7)).toBeVisible();
  await expect(page.getByRole("button", { name: "Lagebild entfernen" })).toBeVisible();
  // Im Modus öffnen Widgets keine Details: ihre Fläche ist still geschaltet.
  await expect(page.locator('[data-tile="lage"] .w-face')).toHaveAttribute("inert", "");
  const c = await center(page, "lage");
  await page.mouse.click(c.x, c.y);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".w-tools")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Bearbeitung beendet. Alles ist gespeichert." })).toBeAttached();
});

test("Langes Drücken startet den Modus; liegen lassen und ziehen verschiebt", async ({ page, isMobile }) => {
  await open(page);
  if (isMobile) {
    // Finger: halten, dann zum Ziel ziehen; die Seite scrollt dabei nicht.
    await touchHold(page, await center(page, "trend"), 700, await center(page, "followups"));
  } else {
    const from = await center(page, "trend");
    const to = await center(page, "followups");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(editSwitch(page)).toHaveAttribute("aria-checked", "true");
  // Das lange Drücken öffnet keine Details.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => ids(page)).toEqual(["lage", "trend", "followups", "chain", "insights", "heatmap", "misc"]);
  await page.reload();
  await expect.poll(() => ids(page)).toEqual(["lage", "trend", "followups", "chain", "insights", "heatmap", "misc"]);

  // Nur kurz gedrückt: nichts passiert außer dem Öffnen der Details.
  if (!isMobile) {
    const c = await center(page, "followups");
    await page.mouse.click(c.x, c.y);
    await expect(page.getByRole("dialog", { name: "Wiedervorlagen" })).toBeVisible();
    await expect(editSwitch(page)).toHaveAttribute("aria-checked", "false");
  }
});

test("Tastatur: Griff mit Pfeiltasten, Pos1 und Ende; gespeichert nach Neuladen", async ({ page, isMobile }) => {
  test.skip(isMobile, "Tastatur nur am Rechner");
  await open(page);
  await editSwitch(page).click();
  await grip(page, "Wiedervorlagen", 2, 7).focus();
  await page.keyboard.press("ArrowRight");
  await expect(grip(page, "Wiedervorlagen", 3, 7)).toBeFocused();
  expect(await ids(page)).toEqual(["lage", "trend", "followups", "chain", "insights", "heatmap", "misc"]);
  await page.keyboard.press("End");
  await expect(grip(page, "Wiedervorlagen", 7, 7)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(grip(page, "Wiedervorlagen", 1, 7)).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Wiedervorlagen: Position 1 von 7" })).toBeAttached();
  await page.reload();
  expect(await ids(page)).toEqual(["followups", "lage", "trend", "chain", "insights", "heatmap", "misc"]);
});

test("Größe: klein, mittel, groß; groß zeigt die ganze Karte an ihrem Platz", async ({ page, isMobile }) => {
  await open(page);
  await editSwitch(page).click();
  const slot = page.locator('.slot[data-tile="followups"]');
  await expect(page.getByRole("group", { name: "Größe von Wiedervorlagen: klein" })).toBeVisible();
  const shrink = page.getByRole("button", { name: "Wiedervorlagen verkleinern" });
  const grow = page.getByRole("button", { name: "Wiedervorlagen vergrößern" });
  await expect(shrink).toBeDisabled();
  await grow.click();
  await expect(page.getByRole("group", { name: "Größe von Wiedervorlagen: mittel" })).toBeVisible();
  await expect(slot).toHaveAttribute("data-size", "m");
  await grow.click();
  await expect(slot).toHaveAttribute("data-size", "l");
  await expect(grow).toBeDisabled();
  // An der Grenze springt der Fokus auf den anderen Knopf, statt verloren zu gehen.
  await expect(shrink).toBeFocused();
  // Groß nimmt die ganze Breite: vier Spalten am Rechner, zwei am Handy.
  await expect(slot).toHaveAttribute(isMobile ? "data-w2" : "data-w4", isMobile ? "2" : "4");
  await page.keyboard.press("Escape");
  await expect(slot.locator(".card").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Wiedervorlagen öffnen" })).toHaveCount(0);
  await page.reload();
  await expect(slot).toHaveAttribute("data-size", "l");
  // Reihen bleiben lückenlos: jede Reihe füllt die ganze Breite.
  const rows = await slots(page).evaluateAll((els) => {
    const by = new Map<number, number>();
    for (const e of els) by.set(Math.round(e.getBoundingClientRect().top), (by.get(Math.round(e.getBoundingClientRect().top)) ?? 0) + e.getBoundingClientRect().width);
    return [...by.values()];
  });
  const full = await page.locator(".tiles").evaluate((e) => e.getBoundingClientRect().width);
  for (const w of rows) expect(w).toBeGreaterThan(full - 60);
});

test("Entfernen mit Rückgängig, Hinzufügen aus der Galerie; FREE sieht gesperrte Widgets mit Tarif", async ({ page }) => {
  await asPlan(page, "free");
  await open(page);
  await editSwitch(page).click();
  await page.getByRole("button", { name: "Performance-Entwicklung entfernen" }).click();
  await expect(page.locator('.slot[data-tile="trend"]')).toHaveCount(0);
  const toast = page.getByRole("group", { name: "Entfernt" });
  await expect(toast).toContainText("„Performance-Entwicklung“ entfernt.");
  await expect(toast.getByRole("button", { name: "Rückgängig" })).toBeFocused();
  await toast.getByRole("button", { name: "Rückgängig" }).click();
  expect(await ids(page)).toEqual(DEFAULT);
  await expect(grip(page, "Performance-Entwicklung", 3, 7)).toBeFocused();

  // Wieder entfernen und aus der Galerie zurückholen: es kommt ans Ende.
  await page.getByRole("button", { name: "Performance-Entwicklung entfernen" }).click();
  await page.getByRole("button", { name: "Widget hinzufügen" }).first().click();
  const gal = page.getByRole("dialog", { name: "Widget hinzufügen" });
  await expect(gal.getByRole("button", { name: /^Performance-Entwicklung/ })).toBeVisible();
  // Gesperrt: ruhig markiert, mit Weg zum passenden Tarif statt Pop-up.
  await expect(gal.getByRole("link", { name: "Scores: in PLUS enthalten, Tarife ansehen" })).toHaveAttribute("href", "/cockpit/tarif?plan=plus&f=dashboard.advanced");
  await expect(gal.getByRole("link", { name: "Zielprognose: in PREMIUM enthalten, Tarife ansehen" })).toHaveAttribute("href", "/cockpit/tarif?plan=premium&f=forecasting");
  await expect(gal.getByRole("button", { name: /^Scores/ })).toHaveCount(0);
  await gal.getByRole("button", { name: /^Performance-Entwicklung/ }).click();
  await expect(gal).toHaveCount(0);
  expect(await ids(page)).toEqual(["lage", "followups", "chain", "insights", "heatmap", "misc", "trend"]);
  await expect(grip(page, "Performance-Entwicklung", 7, 7)).toBeFocused();

  // Ein Widget der Expertenansicht hinzufügen: es bleibt auch in der Kompaktansicht stehen.
  await page.getByRole("button", { name: "Widget hinzufügen" }).first().click();
  await gal.getByRole("button", { name: /^Leistung Tag, Woche/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("switch", { name: "Expertenansicht" })).toHaveAttribute("aria-checked", "false");
  await expect(page.locator('.slot[data-tile="kpis"]')).toBeVisible();
  await page.reload();
  expect(await ids(page)).toEqual(["lage", "followups", "chain", "insights", "heatmap", "misc", "trend", "kpis"]);
});

test("Downgrade: Anordnung und Größen bleiben, Gesperrtes ruht und kommt mit dem Tarif zurück", async ({ page }) => {
  await asPlan(page, "plus");
  await open(page);
  await editSwitch(page).click();
  await page.getByRole("button", { name: "Widget hinzufügen" }).first().click();
  await page.getByRole("dialog", { name: "Widget hinzufügen" }).getByRole("button", { name: /^Scores/ }).click();
  await page.getByRole("button", { name: "Scores vergrößern" }).click();
  await expect(page.locator('.slot[data-tile="scores"]')).toHaveAttribute("data-size", "l");

  await switchPlan(page, "FREE");
  await page.goto("/cockpit");
  await expect(page.locator('.slot[data-tile="scores"]')).toHaveCount(0);
  // Bearbeiten bleibt in FREE möglich.
  await expect(editSwitch(page)).toBeEnabled();

  await switchPlan(page, "PLUS");
  await page.goto("/cockpit");
  await expect(page.locator('.slot[data-tile="scores"]')).toHaveAttribute("data-size", "l");
});

test("Details erscheinen erst beim Anklicken, Escape bringt zurück", async ({ page }) => {
  await seed(page, "/cockpit", {
    days: { "2026-12-01": { counts: { online: 10, calls: 4 }, appointments: { online: 2 } }, "2026-12-03": { counts: { online: 6 } } },
  });
  // Kurzansicht: ein Wert, ein Bild, wenig Text.
  const trend = page.getByRole("region", { name: "Performance-Entwicklung", exact: true });
  await expect(trend.locator(".gl-v")).toHaveText(/%$/);
  await expect(trend.locator('svg[aria-label="Performance-Entwicklung"]')).toHaveCount(0);
  const openBtn = page.getByRole("button", { name: "Performance-Entwicklung öffnen" });
  await openBtn.click();
  const dlg = page.getByRole("dialog", { name: "Performance-Entwicklung" });
  await expect(dlg.locator('svg[aria-label="Performance-Entwicklung"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(openBtn).toBeFocused();
});

test("Sonstiges: Felder anlegen, bewerten, Notiz, eigene Überschrift, löschen mit Rückgängig", async ({ page }) => {
  await open(page);
  const misc = page.getByRole("region", { name: "Sonstiges", exact: true });
  await misc.getByRole("button", { name: "Lebensbereich oder Notiz hinzufügen" }).click();
  const fresh = page.getByRole("dialog", { name: "Neues Feld" });
  await expect(fresh.getByRole("status")).toHaveText("Gespeichert wird, sobald das Feld eine Überschrift hat.");
  await fresh.getByRole("group", { name: "Vorschläge" }).getByRole("button", { name: "Gesundheit" }).click();

  const ed = page.getByRole("dialog", { name: "Gesundheit" });
  await expect(ed.getByRole("status")).toHaveText("Gespeichert");
  await expect(ed.getByRole("radio", { name: "Herz" })).toBeChecked();
  const slider = ed.getByRole("slider", { name: "Bewertung" });
  await expect(slider).toHaveAttribute("aria-valuetext", "noch nicht bewertet");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "7 von 10");
  await expect(ed.locator(".mf-score")).toHaveText("7 / 10");
  await ed.getByRole("textbox", { name: "Notiz" }).fill("Dreimal pro Woche laufen.");
  await ed.getByRole("button", { name: "Fertig" }).click();
  await expect(ed).toHaveCount(0);
  await expect(misc.getByRole("button", { name: "Gesundheit, Herz, 7 von 10, mit Notiz" })).toBeVisible();

  // Plus-Zeichen: eigenes Feld ohne Bewertung
  await misc.getByRole("button", { name: "Feld hinzufügen" }).click();
  const own = page.getByRole("dialog", { name: "Neues Feld" });
  await own.getByRole("textbox", { name: "Überschrift" }).fill("Lesen");
  await own.getByRole("textbox", { name: "Überschrift" }).press("Tab");
  const lesen = page.getByRole("dialog", { name: "Lesen" });
  await lesen.getByRole("radio", { name: "Buch" }).check();
  await expect(lesen.getByRole("radio", { name: "Buch" })).toBeChecked();
  await lesen.getByRole("button", { name: "Ohne Bewertung" }).click();
  await expect(lesen.getByRole("slider")).toHaveCount(0);
  await expect(lesen.getByRole("button", { name: "Bewerten, 0 bis 10" })).toBeVisible();
  await lesen.getByRole("button", { name: "Fertig" }).click();
  await expect(misc.getByRole("button", { name: "Lesen, Buch, ohne Bewertung" })).toBeVisible();

  // Eigene Überschrift des Widgets in den Details
  await page.getByRole("button", { name: "Sonstiges öffnen" }).click();
  const det = page.getByRole("dialog", { name: "Sonstiges" });
  await det.getByRole("textbox", { name: "Überschrift des Widgets" }).fill("Mein Leben");
  await det.getByRole("textbox", { name: "Überschrift des Widgets" }).press("Tab");
  await expect(page.getByRole("dialog", { name: "Mein Leben" })).toBeVisible();
  await page.keyboard.press("Escape");
  const mine = page.getByRole("region", { name: "Mein Leben", exact: true });
  await expect(mine).toBeVisible();

  // Löschen und an den alten Platz zurückholen
  await mine.getByRole("button", { name: /^Gesundheit,/ }).click();
  await page.getByRole("dialog", { name: "Gesundheit" }).getByRole("button", { name: "Löschen" }).click();
  await expect(mine.getByRole("button", { name: /^Gesundheit,/ })).toHaveCount(0);
  await expect(mine.getByRole("status")).toContainText("„Gesundheit“ gelöscht.");
  await expect(mine.getByRole("button", { name: "Rückgängig" })).toBeFocused();
  await mine.getByRole("button", { name: "Rückgängig" }).click();
  await expect(mine.locator(".mf-chip")).toHaveCount(2);
  await expect(mine.locator(".mf-chip").first()).toHaveAccessibleName("Gesundheit, Herz, 7 von 10, mit Notiz");

  await page.reload();
  await expect(mine.locator(".mf-chip")).toHaveCount(2);
  await expect(mine.getByRole("button", { name: "Lesen, Buch, ohne Bewertung" })).toBeVisible();
});

test("Einstellungen und Schnellzugriff führen direkt in den Bearbeitungsmodus", async ({ page, isMobile }) => {
  await open(page);
  await page.goto("/cockpit/einstellungen#dashboard");
  await page.getByRole("link", { name: "Auf dem Dashboard bearbeiten" }).click();
  await expect(page).toHaveURL(/\/cockpit$/);
  await expect(editSwitch(page)).toHaveAttribute("aria-checked", "true");
  await editSwitch(page).click();
  await expect(editSwitch(page)).toHaveAttribute("aria-checked", "false");

  if (isMobile) return;
  const palette = page.getByRole("dialog", { name: "Befehlspalette" });
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible({ timeout: 1000 });
  }).toPass();
  await palette.getByRole("combobox", { name: "Suchen oder Befehl eingeben" }).fill("widgets");
  await palette.getByRole("option", { name: /Dashboard bearbeiten/ }).click();
  await expect(editSwitch(page)).toHaveAttribute("aria-checked", "true");
});

for (const scheme of ["light", "dark"] as const) {
  test(`${scheme === "light" ? "Hell" : "Dunkel"}: Bearbeiten, Galerie und Feld-Editor passen auf jeden Bildschirm`, async ({ page, isMobile }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page);
    const check = async (where: string) => {
      expect(await overflowPx(page), `${where}: Überbreite`).toBeLessThanOrEqual(0);
      if (isMobile) expect(await smallTargets(page), `${where}: kleine Tippflächen`).toEqual([]);
    };
    await check("Dashboard");
    await editSwitch(page).click();
    await check("Bearbeiten");
    await page.getByRole("button", { name: "Widget hinzufügen" }).first().click();
    await check("Galerie");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.getByRole("region", { name: "Sonstiges", exact: true }).getByRole("button", { name: "Lebensbereich oder Notiz hinzufügen" }).click();
    await check("Feld-Editor");
    // Text und Flächen heben sich ab: Wert-Text auf der Widget-Fläche hat Kontrast.
    await page.keyboard.press("Escape");
    const [fg, bg] = await page.locator('.slot[data-tile="trend"] .gl-v').evaluate((el) => {
      const widget = el.closest(".widget")!;
      return [getComputedStyle(el).color, getComputedStyle(widget).backgroundColor];
    });
    expect(fg).not.toBe(bg);
  });
}

test("Farbwelt: Schalter und Ringe übernehmen die gewählten Farben", async ({ page }) => {
  await open(page);
  await page.goto("/cockpit/einstellungen");
  await page.getByRole("button", { name: "Farbwelt Minimal", exact: true }).click();
  await expect(page.getByRole("button", { name: "Farbwelt Minimal", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/cockpit");
  await editSwitch(page).click();
  const [track, teal] = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--teal)";
    document.body.append(probe);
    const t = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(document.querySelector(".edit-sw-t")!).backgroundColor, t];
  });
  expect(track).toBe(teal);
});
