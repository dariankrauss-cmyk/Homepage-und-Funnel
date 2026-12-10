import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts", "worker/**/*.test.ts", "scripts/**/*.test.ts", "preview/**/*.test.ts"],
    environment: "node",
    // Deutsche Zeitzone, damit Sommer- und Winterzeit mitgetestet werden.
    env: { TZ: "Europe/Berlin" },
  },
});
