import { expect, openPlanner, overflowPx, smallTargets, test } from "./fixtures";

test.beforeEach(({ isMobile }) => test.skip(!isMobile, "nur auf dem Handy"));

const PAGES = [
  "/cockpit", "/cockpit/tag", "/cockpit/auswertung", "/cockpit/ziele", "/cockpit/daten",
  "/cockpit/berichte", "/cockpit/einstellungen", "/cockpit/tarif", "/cockpit/konto", "/cockpit/website",
];

for (const path of PAGES) {
  test(`${path}: keine Überbreite bei 390 px`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  });

  test(`${path}: jede Tippfläche ist mindestens 44 px groß`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
    await expect(page.locator("main :is(button, input, select, textarea)").first()).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });
}

test("Eigene Felder: Das offene Formular hat große Tippflächen und passt auf 390 px", async ({ page }) => {
  await openPlanner(page);
  const health = page.getByRole("group", { name: "Gesundheit", exact: true });
  await health.getByRole("button", { name: "Eigenes Feld unter Gesundheit hinzufügen" }).click();
  await health.getByRole("button", { name: "Meditation unter Gesundheit hinzufügen" }).click();
  await expect(health.getByRole("button", { name: "Rückgängig" })).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
});

test("Fehler 4: Kopfzeile und untere Leiste verdecken keine Schaltfläche", async ({ page }) => {
  await openPlanner(page);
  const covered = await page.evaluate(async () => {
    const out: string[] = [];
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    for (const el of document.querySelectorAll<HTMLElement>("main button:not([disabled])")) {
      for (const block of ["start", "end"] as const) {
        el.scrollIntoView({ block });
        await frame();
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!hit || !(el === hit || el.contains(hit))) out.push(`${el.getAttribute("aria-label") ?? el.textContent} (${block})`);
      }
    }
    return out;
  });
  expect(covered).toEqual([]);
});

test("Die untere Leiste führt zu allen Bereichen", async ({ page }) => {
  await page.goto("/cockpit");
  const nav = page.getByRole("navigation", { name: "Bereiche" });
  await expect(nav).toBeInViewport();
  // Vier Bereiche direkt in der Leiste, der Rest hinter „Mehr“. Kurze Beschriftungen, volle Namen für Bildschirmleser.
  await expect(nav.locator(".nv:visible").locator(".nv-s:visible, .nv-l:visible")).toHaveText(["Start", "Planung", "Analyse", "Ziele", "Mehr"]);
  for (const [name, url, title] of [
    ["Tagesplanung", "/cockpit/tag", "Tagesplanung"],
    ["Analyse", "/cockpit/auswertung", "Analyse"],
    ["Ziele", "/cockpit/ziele", "Ziele und Reflexion"],
    ["Dashboard", "/cockpit", "Dashboard"],
  ]) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${url}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
  for (const [name, url, title] of [
    ["Berichte", "/cockpit/berichte", "Briefing und Berichte"],
    ["Daten", "/cockpit/daten", "Daten, Sicherung und Übernahme"],
    ["Einstellungen", "/cockpit/einstellungen", "Einstellungen"],
    ["Tarif", "/cockpit/tarif", "Tarif und Abo"],
    ["Konto", "/cockpit/konto", "Konto"],
  ]) {
    await nav.getByRole("button", { name: "Mehr" }).click();
    const sheet = page.getByRole("dialog", { name: "Weitere Bereiche" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${url}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(sheet).toHaveCount(0);
  }
  // Steht man auf einer Seite hinter „Mehr“, ist „Mehr“ markiert.
  await expect(nav.getByRole("button", { name: "Mehr" })).toHaveClass(/\bon\b/);
  // die Beschriftungen passen in die Leiste
  const clipped = await nav.locator(".nv-l, .nv-s").evaluateAll((els) =>
    els.filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(clipped).toEqual([]);
});

test("Monatskalender: Vormonat blättern und einen Tag öffnen", async ({ page }) => {
  await page.goto("/cockpit");
  // Der Kalender steht in den Details des Widgets „Disziplin“.
  await page.getByRole("button", { name: "Disziplin öffnen" }).click();
  const cal = page.getByRole("dialog", { name: "Disziplin" });
  await cal.getByRole("button", { name: "Vormonat" }).click();
  await expect(cal.getByText("November 2026", { exact: true })).toBeVisible();
  await cal.getByRole("button", { name: /^30\. November 2026:/ }).click();
  await expect(page.getByLabel("Tag wählen")).toHaveValue("2026-11-30");
});
