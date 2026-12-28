import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

// The project has one .env, one folder up. Only the two public values are taken from it, so the
// database addresses and secrets in that file never enter this process.
const file = process.env.SENTINEL_ENV_FILE ? resolve("..", process.env.SENTINEL_ENV_FILE) : resolve("../.env");
const shared = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const env = {
  SUPABASE_URL: shared.SUPABASE_URL ?? "",
  SUPABASE_PUBLISHABLE_KEY: shared.SUPABASE_PUBLISHABLE_KEY ?? "",
};

/** @type {import('next').NextConfig} */
export default {
  env,
  poweredByHeader: false,
  // The image optimiser of Next 14 has open security notices, and nothing here needs it.
  images: { unoptimized: true },
  reactStrictMode: true,
  distDir: process.env.SENTINEL_DIST ?? ".next",
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }];
  },
};
