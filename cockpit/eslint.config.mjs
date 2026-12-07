import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Statischer Export ohne Bildserver: next/image könnte nichts optimieren. Die
      // einzigen Bilder sind eigene Logos als data:-Adresse in fester Größe.
      "@next/next/no-img-element": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Zwischendateien von "wrangler dev" und der Vorschau-Build.
    ".wrangler/**",
    "preview/dist/**",
  ]),
]);

export default eslintConfig;
