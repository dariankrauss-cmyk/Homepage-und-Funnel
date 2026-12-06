import { defineConfig } from "@playwright/test";

/**
 * Oberflächentests. Der Server läuft als Produktions-Build auf einem eigenen
 * Port, damit nie ein alter Stand getestet wird, der noch auf 3000 läuft.
 */
const PORT = Number(process.env.E2E_PORT ?? 3210);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    trace: "off",
  },
  projects: [
    { name: "rechner", use: { browserName: "chromium", viewport: { width: 1440, height: 1000 } } },
    {
      name: "handy",
      use: { browserName: "chromium", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/cockpit`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
});
