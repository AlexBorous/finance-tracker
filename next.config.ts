import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_BUILD_DIR || ".next",
  serverExternalPackages: ["better-sqlite3"],
  // Local-only app: bind to localhost via the dev/start scripts.
};

export default nextConfig;
