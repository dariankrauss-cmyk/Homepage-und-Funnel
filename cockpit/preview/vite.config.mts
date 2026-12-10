import path from "node:path";
import { defineConfig } from "vite";

const here = import.meta.dirname;

export default defineConfig({
  root: here,
  logLevel: "warn",
  resolve: {
    alias: {
      "@": path.resolve(here, "../src"),
      "next/link": path.resolve(here, "shims/link.tsx"),
      "next/navigation": path.resolve(here, "shims/navigation.ts"),
    },
  },
  // Jede Umgebungsvariable, die der Code liest, braucht hier einen Wert:
  // Im Browser gibt es kein process.env. Die Vorschau hat keine Konten und
  // keinen Server, aber den klar beschrifteten Testmodus für die Tarife.
  define: {
    "process.env.NEXT_PUBLIC_COCKPIT_PREVIEW": JSON.stringify("1"),
    "process.env.NODE_ENV": JSON.stringify("production"),
    "process.env.NEXT_PUBLIC_DEV_TOOLS": JSON.stringify("1"),
    "process.env.NEXT_PUBLIC_PLAN_SOURCE": JSON.stringify("beta"),
    "process.env.NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY": JSON.stringify(""),
    "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(""),
    "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify(""),
    "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify(""),
    "process.env.NEXT_PUBLIC_LEGAL_BASE": JSON.stringify(""),
    "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify(""),
  },
  build: {
    rollupOptions: {
      // "use client" ist für Next.js gedacht und hier ohne Bedeutung.
      onwarn(w, warn) {
        if (w.code !== "MODULE_LEVEL_DIRECTIVE") warn(w);
      },
    },
    outDir: path.resolve(here, "dist"),
    emptyOutDir: true,
    assetsInlineLimit: 10_000_000,
    cssCodeSplit: false,
    lib: { entry: path.resolve(here, "main.tsx"), formats: ["iife"], name: "CockpitVorschau", fileName: () => "app.js", cssFileName: "app" },
  },
});
