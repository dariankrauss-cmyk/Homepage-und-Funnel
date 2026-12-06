import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Das Repo enthält daneben die Website mit eigener package-lock.json.
  turbopack: { root: path.join(__dirname) },
  poweredByHeader: false,
};

export default nextConfig;
