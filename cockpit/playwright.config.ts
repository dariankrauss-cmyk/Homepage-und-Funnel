import { defineConfig } from "@playwright/test";

/**
 * Oberflächentests. Getestet wird der statische Produktions-Build (out/),
 * ausgeliefert von "wrangler dev": Das ist Cloudflares eigener Server im
 * Kleinen, mit denselben Weiterleitungen, Headern und 404-Regeln wie live.
 * wrangler baut vorher selbst (build.command in wrangler.jsonc). Eigener Port,
 * damit nie ein alter Stand getestet wird, der noch auf 3000 läuft.
 */
const PORT = Number(process.env.E2E_PORT ?? 3210);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    trace: "off",
    // Ohne Übergänge: Tests prüfen Zustände, nicht Animationen.
    reducedMotion: "reduce",
  },
  projects: [
    { name: "rechner", use: { browserName: "chromium", viewport: { width: 1440, height: 1000 } } },
    {
      name: "handy",
      use: { browserName: "chromium", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: `npx wrangler dev --port ${PORT} --ip 127.0.0.1 --show-interactive-dev-session=false`,
    url: `http://127.0.0.1:${PORT}/cockpit`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    // Testbuild: Testmodus (simulierter Tarif) eingebaut, damit FREE, PLUS und
    // PREMIUM geprüft werden können. check-build.mjs lässt das nur hier zu.
    // NEXT_PUBLIC_LEGAL_BASE: Rechtstexte verlinkt, wie im veröffentlichten Build.
    env: { NEXT_TELEMETRY_DISABLED: "1", WRANGLER_SEND_METRICS: "false", NEXT_PUBLIC_DEV_TOOLS: "1", NEXT_PUBLIC_LEGAL_BASE: "https://example.test" },
  },
});
