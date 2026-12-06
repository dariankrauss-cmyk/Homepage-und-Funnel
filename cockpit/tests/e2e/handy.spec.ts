import { expect, openPlanner, test } from "./fixtures";

test.beforeEach(({ isMobile }) => test.skip(!isMobile, "nur auf dem Handy"));

const PAGES = ["/cockpit", "/cockpit/tag", "/cockpit/daten"];

for (const path of PAGES) {
  test(`${path}: keine Überbreite bei 390 px`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
    expect(o.sw).toBeLessThanOrEqual(o.w);
  });

  test(`${path}: jede Tippfläche ist mindestens 44 px groß`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
    await expect(page.locator("main button").first()).toBeVisible();
    const small = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button]")) {
        if (el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
        const target = el.closest("label") ?? el;
        const r = target.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
        if (r.height < 44 || r.width < 44) out.push(`${el.tagName.toLowerCase()} „${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}“ ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    });
    expect(small).toEqual([]);
  });
}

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
  await nav.getByRole("link", { name: "Tagesplanung" }).click();
  await expect(page).toHaveURL(/\/cockpit\/tag$/);
  await nav.getByRole("link", { name: "Daten" }).click();
  await expect(page).toHaveURL(/\/cockpit\/daten$/);
});

test("Monatskalender: Vormonat blättern und einen Tag öffnen", async ({ page }) => {
  await page.goto("/cockpit");
  await page.getByRole("button", { name: "Vormonat" }).click();
  await expect(page.getByText("November 2026", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^30\. November 2026:/ }).click();
  await expect(page.getByLabel("Tag wählen")).toHaveValue("2026-11-30");
});
