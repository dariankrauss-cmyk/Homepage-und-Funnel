import { expect, test as base, type Page } from "@playwright/test";

/** Alle Tests laufen an einem festen Tag: Sonntag, 6. Dezember 2026 (KW 49). */
export const TODAY = "2026-12-06";
export const at = (date: string) => new Date(`${date}T10:00:00+01:00`);

/** Jede Seite startet leer, mit fester Uhr, und darf keine Konsolenfehler werfen. */
export const test = base.extend({
  page: async ({ page }, run) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    await page.clock.setFixedTime(at(TODAY));
    await run(page);
    expect(problems, "Die Konsole bleibt ohne Fehler und Warnungen").toEqual([]);
  },
});

export { expect };

export const plus = (page: Page, task: string) => page.locator(`.plus[aria-label="${task} hochzählen"]`);
export const counter = (page: Page, task: string) => page.locator(".trow", { hasText: task }).locator(".tcnt");
export const ring = (page: Page) => page.getByRole("region", { name: "Aufgaben des Tages" }).getByRole("img").first();
export const visible = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

export async function openPlanner(page: Page) {
  await page.goto("/cockpit/tag");
  await expect(plus(page, "Online-Akquise")).toBeVisible();
}

export async function openDay(page: Page, date: string) {
  await page.getByLabel("Tag wählen").fill(date);
  await expect(page.getByLabel("Tag wählen")).toHaveValue(date);
}

/**
 * Wie viele Pixel die Seite breiter ist als der Bildschirm. Gemessen gegen die
 * eingestellte Breite, nicht gegen innerWidth: Am Handy wächst innerWidth mit
 * zu breitem Inhalt mit, dann fiele Überbreite nie auf.
 */
export async function overflowPx(page: Page): Promise<number> {
  const width = page.viewportSize()!.width;
  return (await page.evaluate(() => document.documentElement.scrollWidth)) - width;
}

/**
 * Sichtbare Bedienelemente unter 44 × 44 px, am Handy zu klein zum sicheren
 * Tippen. Ein Feld in einem Label zählt mit der Fläche des Labels.
 */
export async function smallTargets(page: Page): Promise<string[]> {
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

/**
 * Simulierter Tarif über den Testmodus des Testbuilds (im veröffentlichten
 * Build gibt es ihn nicht). Gilt ab dem ersten Laden der Seite; danach lässt
 * er sich in den Einstellungen unter „Testmodus“ ändern.
 */
export async function asPlan(page: Page, plan: "free" | "plus" | "premium", status = plan === "free" ? "none" : "active") {
  await page.addInitScript(([p, s]) => {
    if (!localStorage.getItem("cockpit-devplan")) localStorage.setItem("cockpit-devplan", JSON.stringify({ plan: p, status: s }));
  }, [plan, status]);
}

/** Wechselt den simulierten Tarif über die Einstellungen, wie es eine Person täte. */
export async function switchPlan(page: Page, name: "Aus" | "FREE" | "PLUS" | "PREMIUM") {
  await page.goto("/cockpit/einstellungen#testmodus");
  await page.getByRole("group", { name: "Tarif simulieren" }).getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("group", { name: "Tarif simulieren" }).getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
}

/**
 * Startet in der Expertenansicht, wie nach einem Klick auf den Schalter. Für
 * Tests, die Rechenwege und Detailkarten prüfen; die Kompaktansicht blendet
 * sie aus. Gilt ab dem ersten Laden; danach bleibt, was die Seite speichert.
 */
export async function expertView(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("cockpit-prefs")) localStorage.setItem("cockpit-prefs", JSON.stringify({ view: "expert" }));
  });
}
