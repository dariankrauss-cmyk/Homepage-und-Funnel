import { expect, openPlanner, test } from "./fixtures";

test("Hell und dunkel lassen sich umschalten und bleiben nach dem Neuladen", async ({ page, isMobile }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/cockpit");
  const toggle = isMobile
    ? page.getByRole("button", { name: "Hell oder dunkel umschalten" })
    : page.getByRole("button", { name: "Hell / dunkel" });
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await bg();
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await bg()).not.toBe(light);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("Tastatur: Fokus ist sichtbar und Zähler lassen sich bedienen", async ({ page, isMobile }) => {
  test.skip(isMobile, "Tastatur nur am Rechner");
  await openPlanner(page);
  const plusBtn = page.locator('.plus[aria-label="Calls hochzählen"]');
  await plusBtn.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(plusBtn).toBeFocused();
  const outline = await plusBtn.evaluate((el) => getComputedStyle(el).outlineStyle + " " + getComputedStyle(el).outlineWidth);
  expect(outline).not.toMatch(/^none|\s0px$/);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(page.locator(".trow", { hasText: "Calls" }).locator(".tcnt")).toHaveText(/^2\s*\//);
});

test("Der Dialog Aufgaben verwalten schließt mit Escape", async ({ page }) => {
  await openPlanner(page);
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
