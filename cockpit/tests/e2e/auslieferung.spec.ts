import { test as base } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * Auslieferung wie bei Cloudflare. Die Tests laufen gegen "wrangler dev", das
 * public/_redirects, public/_headers und die Regeln aus wrangler.jsonc genauso
 * anwendet wie Cloudflare live.
 */

test("Die Startadresse führt ins Cockpit, auch ohne JavaScript", async ({ page, request }) => {
  // Der Server leitet selbst weiter, nicht erst das Skript im Browser.
  const res = await request.get("/", { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(new URL(res.headers().location, "http://x").pathname).toBe("/cockpit");

  await page.goto("/");
  await expect(page).toHaveURL(/\/cockpit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("Ein Schrägstrich am Ende der Adresse schadet nicht", async ({ page }) => {
  await page.goto("/cockpit/ziele/");
  await expect(page).toHaveURL(/\/cockpit\/ziele$/);
  await expect(page.getByRole("heading", { level: 1, name: /Ziele/ })).toBeVisible();
});

test("Alte Lesezeichen der Namensliste führen zum Dashboard", async ({ page, request }) => {
  for (const path of ["/cockpit/npl", "/cockpit/npl/"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(301);
    expect(new URL(res.headers().location, "http://x").pathname, path).toBe("/cockpit");
  }
  await page.goto("/cockpit/npl");
  await expect(page).toHaveURL(/\/cockpit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("Jede Seite kommt mit Sicherheits-Headern", async ({ request }) => {
  for (const path of ["/cockpit", "/cockpit/tag", "/cockpit/auswertung", "/cockpit/ziele", "/cockpit/daten", "/cockpit/einstellungen"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    const h = res.headers();
    expect(h["content-security-policy"], path).toContain("default-src 'self'");
    expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"], path).toContain("object-src 'none'");
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["x-frame-options"], path).toBe("DENY");
    expect(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    // Seiten werden bei jedem Aufruf frisch geprüft, damit ein Update sofort ankommt.
    expect(h["cache-control"] ?? "", path).not.toContain("immutable");
  }
});

test("Programmdateien werden dauerhaft zwischengespeichert", async ({ page, request }) => {
  await page.goto("/cockpit");
  const src = await page.locator('script[src^="/_next/static/"]').first().getAttribute("src");
  expect(src).toBeTruthy();
  const res = await request.get(src!);
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("immutable");
});

// Eigene Konsolenprüfung: Der Browser meldet die 404 der Seite selbst als
// Fehler, das ist hier gewollt. Alles andere bleibt ein Fehler.
base("Unbekannte Adressen zeigen eine deutsche Fehlerseite", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !/status of 404/.test(m.text())) problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));

  const res = await page.goto("/cockpit/gibt-es-nicht");
  expect(res?.status()).toBe(404);
  await expect(page).toHaveTitle(/^Seite nicht gefunden/);
  await expect(page.getByRole("heading", { level: 1, name: "Diese Seite gibt es nicht" })).toBeVisible();
  await page.getByRole("link", { name: "Zum Cockpit" }).click();
  await expect(page).toHaveURL(/\/cockpit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  expect(problems, "Die Konsole bleibt ohne weitere Fehler").toEqual([]);
});
