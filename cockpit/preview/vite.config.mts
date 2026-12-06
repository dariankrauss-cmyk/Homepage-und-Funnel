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
  define: {
    "process.env.NEXT_PUBLIC_COCKPIT_PREVIEW": JSON.stringify("1"),
    "process.env.NODE_ENV": JSON.stringify("production"),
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
