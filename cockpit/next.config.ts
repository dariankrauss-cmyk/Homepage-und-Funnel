import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Rein statische Seiten in out/, ausgeliefert von Cloudflare (wrangler.jsonc).
  // Die App braucht keinen eigenen Server: Daten liegen auf dem Gerät und
  // später bei Supabase. Cache Components gehen mit dem statischen Export
  // (noch) nicht, siehe node_modules/next/dist/docs/app/guides/static-exports.md.
  output: "export",
  // Das Repo enthält daneben die Website mit eigener package-lock.json.
  turbopack: { root: path.join(__dirname) },
  poweredByHeader: false,
};

export default nextConfig;
