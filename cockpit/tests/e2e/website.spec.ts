import type { Locator, Page } from "@playwright/test";
import { expect, overflowPx, test } from "./fixtures";

/**
 * Website-Statistik. Im Testbuild gibt es keinen Server mit Konten; die Seite
 * sagt das und zeigt nur auf Wunsch erfundene, gekennzeichnete Beispieldaten
 * (Testmodus). Die Beispieldaten hängen nur vom Datum ab, die Uhr steht fest.
 */

const zahl = (s: string | null) => Number((s ?? "").replace(/[^\d,]/g, "").replace(",", "."));
const card = (page: Page, id: string) => page.locator(`#${id}`);

async function openDemo(page: Page) {
  await page.goto("/cockpit/website");
  await page.getByRole("button", { name: "Mit Beispieldaten ansehen" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Testmodus:" })).toContainText("erfundene Beispieldaten");
  await expect(card(page, "kalender")).toBeVisible();
}

async function tooSmall(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [role=button]")) {
      if (el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
      const target = el.closest("label") ?? el;
      const r = target.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
      if (r.height < 44 || r.width < 44) out.push(`${el.tagName.toLowerCase()} „${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}“ ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return out;
  });
}

/** Werte der Tage im angezeigten Monat, aus den Feldern gelesen */
async function cellValues(cal: Locator): Promise<number[]> {
  return (await cal.locator(".wcal-g button.wcal-c b").allTextContents()).map(zahl);
}

test("Ohne Server: ehrlicher Hinweis, Beispieldaten nur auf Wunsch und gekennzeichnet", async ({ page }) => {
  await page.goto("/cockpit/website");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Website-Statistik");
  await expect(page.getByRole("heading", { name: "Website-Statistik braucht den Server" })).toBeVisible();
  await expect(page.locator(".kpi")).toHaveCount(0);
  await page.getByRole("button", { name: "Mit Beispieldaten ansehen" }).click();
  const banner = page.getByRole("status").filter({ hasText: "Testmodus:" });
  await expect(banner).toContainText("keine echten Besuche");
  await expect(page.locator(".kpi")).toHaveCount(5);
  await banner.getByRole("button", { name: "Beispieldaten ausblenden" }).click();
  await expect(page.locator(".kpi")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Website-Statistik braucht den Server" })).toBeVisible();
});

test("Website steht im Testmodus in Navigation und Befehlspalette", async ({ page, isMobile }) => {
  await page.goto("/cockpit");
  const nav = page.getByRole("navigation", { name: "Bereiche" });
  if (isMobile) {
    await nav.getByRole("button", { name: "Mehr" }).click();
    await page.getByRole("dialog", { name: "Weitere Bereiche" }).getByRole("link", { name: "Website", exact: true }).click();
  } else {
    await nav.getByRole("link", { name: "Website", exact: true }).click();
  }
  await expect(page).toHaveURL(/\/cockpit\/website$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Website-Statistik");

  await page.goto("/cockpit");
  const palette = page.getByRole("dialog", { name: "Befehlspalette" });
  // Das Kürzel greift, sobald die Seite bereit ist.
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible({ timeout: 1000 });
  }).toPass();
  await palette.getByRole("combobox", { name: "Suchen oder Befehl eingeben" }).fill("besucher");
  await palette.getByRole("option", { name: "Website-Statistik" }).click();
  await expect(page).toHaveURL(/\/cockpit\/website$/);
});

test("Kennzahlen: Zeitraum wählen, Anfragequote mit Zähler und Nenner", async ({ page }) => {
  await openDemo(page);
  const range = page.locator(".ws-range");
  await expect(range).toHaveText("7. Nov – 6. Dez 2026");
  const quote = page.locator(".kpi", { hasText: "Anfragequote" });
  const check = async () => {
    const sub = (await quote.locator(".sb").textContent()) ?? "";
    const m = /([\d.]+) Anfragen? auf ([\d.]+) Besuche?/.exec(sub);
    expect(m, `Zähler und Nenner stehen da: ${sub}`).not.toBeNull();
    const [l, e] = [zahl(m![1]), zahl(m![2])];
    await expect(page.locator(".kpi", { hasText: "Besuche" }).first().locator(".vl")).toHaveText(e.toLocaleString("de-DE"));
    await expect(page.locator(".kpi", { hasText: "Anfragen" }).first().locator(".vl")).toHaveText(l.toLocaleString("de-DE"));
    await expect(quote.locator(".vl")).toHaveText(`${(l / e * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`);
  };
  await check();
  await page.getByRole("group", { name: "Zeitraum" }).getByRole("button", { name: "7 Tage" }).click();
  await expect(range).toHaveText("30. Nov – 6. Dez 2026");
  await check();
  await page.getByRole("group", { name: "Zeitraum" }).getByRole("button", { name: "12 Monate" }).click();
  await expect(range).toHaveText("8. Dez 2025 – 6. Dez 2026");
  await check();
  // Der Vorzeitraum vor dem ersten gezählten Tag wird nicht verglichen.
  await expect(page.locator(".kpi", { hasText: "Besuche" }).first()).toContainText("davor nicht gezählt");
  await page.getByRole("button", { name: "Aktualisieren" }).click();
  await check();
});

test("Verlauf: Kennzahl wählen, Vorzeitraum gestrichelt, ab 90 Tagen je Woche", async ({ page }) => {
  await openDemo(page);
  const v = card(page, "verlauf");
  await expect(v.locator(".sub")).toHaveText("Besuche je Tag");
  await expect(v.locator("path.cmp")).toHaveCount(1);
  await v.getByRole("checkbox", { name: "Vorzeitraum gestrichelt" }).uncheck();
  await expect(v.locator("path.cmp")).toHaveCount(0);
  await v.getByRole("checkbox", { name: "Vorzeitraum gestrichelt" }).check();
  await v.getByRole("group", { name: "Kennzahl im Verlauf" }).getByRole("button", { name: "Anfragen" }).click();
  await expect(v.locator(".sub")).toHaveText("Anfragen je Tag");
  await expect(v.locator(".ana-line b")).toHaveText(/^[\d.]+ Anfragen?$/);
  await page.getByRole("group", { name: "Zeitraum" }).getByRole("button", { name: "12 Monate" }).click();
  await expect(v.locator(".sub")).toHaveText("Anfragen je Woche");
  // Per Tastatur durch die Punkte: der Hinweis nennt die Woche.
  await v.locator(".chart-i").focus();
  await page.keyboard.press("End");
  await expect(v.locator(".tip")).toContainText("Woche 30. Nov – 6. Dez");
});

test("Kalender: blättern, Tag öffnen, Jahr ansehen, Monat aus dem Jahr öffnen", async ({ page }) => {
  await openDemo(page);
  const cal = card(page, "kalender");
  const title = cal.locator(".wcal-h b");
  await expect(title).toHaveText("Dezember 2026");
  await expect(cal.getByRole("button", { name: "Folgemonat" })).toBeDisabled();
  // Heute (6.12.) ist markiert, künftige Tage sind keine Schaltflächen.
  await expect(cal.locator(".wcal-c.now")).toHaveCount(1);
  await expect(cal.locator(".wcal-g button.wcal-c")).toHaveCount(6);

  await cal.getByRole("button", { name: "Vormonat" }).click();
  await expect(title).toHaveText("November 2026");
  // Ein anderer Zeitraum oben lässt den Kalender, wo er ist.
  await page.getByRole("group", { name: "Zeitraum" }).getByRole("button", { name: "90 Tage" }).click();
  await expect(page.locator(".ws-range")).toHaveText("8. Sep – 6. Dez 2026");
  await expect(page.locator(".ws-busy")).toHaveCount(0);
  await expect(title).toHaveText("November 2026");
  // Die Summe im Satz ist die Summe der Tage.
  const values = await cellValues(cal);
  expect(values).toHaveLength(30);
  const sum = values.reduce((a, b) => a + b, 0);
  await expect(cal.locator(".wcal-sum b").first()).toHaveText(`${sum.toLocaleString("de-DE")} Besuche`);
  const best = Math.max(...values);
  await expect(cal.locator(".wcal-sum")).toContainText(`(${best.toLocaleString("de-DE")} Besuche)`);

  const day = cal.getByRole("button", { name: /^Montag, 30\. November 2026: / });
  const dayValue = zahl(await day.locator("b").textContent());
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  const detail = cal.locator(".wday");
  await expect(detail.getByRole("heading", { level: 3 })).toHaveText("Montag, 30. November 2026");
  await expect(detail.locator(".ana-stat", { hasText: "Besuche" }).locator(".ana-v")).toHaveText(dayValue.toLocaleString("de-DE"));
  await expect(detail).toContainText("Eine Woche davor (Mo 23. Nov)");
  await expect(detail).toContainText("Quellen der Besuche");
  await expect(detail).toContainText(/Startseite \d+/);
  await detail.getByRole("button", { name: "Tag schließen" }).click();
  await expect(detail).toHaveCount(0);

  // Kennzahl wechseln: Felder zeigen Anfragen
  await cal.getByRole("group", { name: "Kennzahl im Kalender" }).getByRole("button", { name: "Anfragen" }).click();
  await expect(cal.getByRole("button", { name: /^Montag, 30\. November 2026: \d+ Anfragen?$/ })).toBeVisible();

  await cal.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: "Jahr" }).click();
  await expect(title).toHaveText("2026");
  await expect(cal.locator(".wyear-t.now")).toContainText("Dez · 6 Tage");
  await expect(cal.getByRole("button", { name: "Folgejahr" })).toBeDisabled();
  await cal.getByRole("button", { name: /^Oktober 2026: / }).click();
  await expect(title).toHaveText("Oktober 2026");
  await expect(cal.locator(".wcal-g button.wcal-c")).toHaveCount(31);
});

test("Kalender: zurück bis zum ersten gezählten Monat, davor nichts Erfundenes", async ({ page }) => {
  await openDemo(page);
  const cal = card(page, "kalender");
  const prev = cal.getByRole("button", { name: "Vormonat" });
  for (let i = 0; i < 30 && (await prev.isEnabled()); i++) {
    const before = await cal.locator(".wcal-h b").textContent();
    await prev.click();
    await expect(cal.locator(".wcal-h b")).not.toHaveText(before ?? "");
    await expect(cal.locator(".wcal-g")).toBeVisible();
  }
  await expect(cal.locator(".wcal-h b")).toHaveText("Juni 2025");
  await expect(prev).toBeDisabled();
  // Der 1. Juni lag vor dem ersten Zählen: „–“ statt 0, nicht wählbar.
  await expect(cal.locator(".wcal-c.off")).toHaveCount(1);
  await expect(cal.locator(".wcal-c.off")).toHaveText("1–");
  await expect(cal.locator(".wcal-sum")).toContainText("an 29 gezählten Tagen");
  await cal.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: "Jahr" }).click();
  await expect(cal.locator(".wcal-h b")).toHaveText("2025");
  await expect(cal.locator(".wyear-t.off")).toHaveCount(5);
  await expect(cal.getByRole("button", { name: "Vorjahr" })).toBeDisabled();
});

test("Funnels: Anteile und Engpass sind aus den Zahlen nachrechenbar", async ({ page }) => {
  await openDemo(page);
  const f = card(page, "funnels");
  for (const [name, steps] of [["Termin", 3], ["Leitfaden", 3], ["Finanz-Check", 8]] as const) {
    await f.getByRole("group", { name: "Funnel" }).getByRole("button", { name }).click();
    const items = f.locator("ol.fun > li");
    await expect(items).toHaveCount(steps);
    const labels = await items.locator(".fun-l").allTextContents();
    const values = (await items.locator(".fun-v").allTextContents()).map(zahl);
    let neck = -1;
    let min = Infinity;
    for (let i = 1; i < steps; i++) {
      const share = values[i] / values[i - 1];
      await expect(items.nth(i).locator(".fun-s")).toContainText(`${Math.round(share * 100)} % von „${labels[i - 1]}“`);
      if (values[i - 1] >= 20 && share < min) {
        min = share;
        neck = i;
      }
    }
    expect(neck, "Engpass gefunden").toBeGreaterThan(0);
    await expect(items.nth(neck)).toHaveClass(/neck/);
    await expect(f.locator(".pill", { hasText: "Engpass" })).toHaveCount(1);
    await expect(f.locator(".ana-line b")).toHaveText(`${values[steps - 1].toLocaleString("de-DE")} Anfragen`);
  }
  await f.getByRole("group", { name: "Funnel" }).getByRole("button", { name: "Termin" }).click();
  const after = (await f.locator(".ws-after").textContent()) ?? "";
  const m = /Danach: ([\d.]+) × Kalender geöffnet bei ([\d.]+) Aufrufen der Danke-Seite \((\d+) %\)/.exec(after);
  expect(m, after).not.toBeNull();
  expect(Number(m![3])).toBe(Math.round((zahl(m![1]) / zahl(m![2])) * 100));
});

test("Quellen, Kampagnen, Seiten, Geräte und Klicks stehen mit Zahlen da", async ({ page }) => {
  await openDemo(page);
  const sources = page.locator(".card", { has: page.getByRole("heading", { name: "Quellen", exact: true }) });
  const shares = (await sources.locator("tbody td:nth-child(3)").allTextContents()).map(zahl);
  expect(shares.length).toBeGreaterThan(3);
  // gerundete Anteile ergeben zusammen rund 100 %
  expect(Math.abs(shares.reduce((a, b) => a + b, 0) - 100)).toBeLessThanOrEqual(shares.length);
  const campaigns = page.locator(".card", { has: page.getByRole("heading", { name: "Kampagnen" }) });
  const row = campaigns.locator("tbody tr", { hasText: "herbst-termin" });
  await expect(row).toBeVisible();
  const [visits, leads, quote] = (await row.locator("td.num").allTextContents()).map(zahl);
  expect(quote).toBeCloseTo(Math.round((leads / visits) * 1000) / 10, 5);
  await expect(page.locator(".card", { has: page.getByRole("heading", { name: "Seiten" }) }).locator("tbody tr").first()).toContainText("Startseite");
  await expect(page.getByRole("list", { name: "Geräte" }).locator("li")).toHaveCount(3);
  await expect(page.locator(".card", { has: page.getByRole("heading", { name: "Weitere Klicks" }) })).toContainText("WhatsApp-Link geöffnet");
  await expect(page.getByRole("heading", { name: "So wird gezählt" })).toBeVisible();
});

test("Website am Handy: keine Überbreite, Tippflächen ab 44 px, auch im Tagesdetail und im Jahr", async ({ page, isMobile }) => {
  test.skip(!isMobile, "nur auf dem Handy");
  await openDemo(page);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  expect(await tooSmall(page)).toEqual([]);
  const cal = card(page, "kalender");
  await cal.getByRole("button", { name: /^Freitag, 4\. Dezember 2026: / }).click();
  await expect(cal.locator(".wday")).toBeInViewport();
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  expect(await tooSmall(page)).toEqual([]);
  await cal.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: "Jahr" }).click();
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  expect(await tooSmall(page)).toEqual([]);
});

test("Dunkler Modus: Kalenderfelder bleiben lesbar", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openDemo(page);
  const cell = card(page, "kalender").locator(".wcal-c.l4").first();
  await expect(cell).toBeVisible();
  const [fg, bg] = await cell.evaluate((el) => {
    const cs = getComputedStyle(el);
    return [cs.color, cs.backgroundColor];
  });
  // rgb(…) mit 0–255, gemischte Farben als color(srgb …) mit 0–1
  const lum = (c: string) => {
    const unit = c.startsWith("color(") ? 1 : 255;
    const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => {
      const s = v / unit;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
});
