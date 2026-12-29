import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

// The project has one .env, one folder up. Only the two public values are taken from it, so the
// database addresses and secrets in that file never enter this process.
// A host such as Vercel has no such file and gives the values as settings of the project.
const file = process.env.SENTINEL_ENV_FILE ? resolve("..", process.env.SENTINEL_ENV_FILE) : resolve("../.env");
const shared = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const env = {
  SUPABASE_URL: shared.SUPABASE_URL || process.env.SUPABASE_URL || "",
  SUPABASE_PUBLISHABLE_KEY: shared.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "",
};

if (process.env.VERCEL) {
  // Only for a scoring service on another host. The one in vercel.json is bound when the site runs, not when it is built.
  const api = process.env.SENTINEL_API ?? "";
  const missing = Object.entries(env).filter(([, value]) => !value).map(([name]) => name);
  const wrong = missing.length ? `missing ${missing.join(", ")}` : !api || api.startsWith("https://") ? "" : "SENTINEL_API must start with https://";
  if (wrong) throw new Error(`Vercel settings: ${wrong}. Set them under Project Settings, Environment Variables, then deploy again.`);
}

/** @type {import('next').NextConfig} */
export default {
  env,
  poweredByHeader: false,
  // Nothing here needs the image optimiser, so it stays off.
  images: { unoptimized: true },
  reactStrictMode: true,
  // Without this, Next takes any lock file higher up on the computer as the top of the project.
  outputFileTracingRoot: resolve(".."),
  distDir: process.env.SENTINEL_DIST ?? ".next",
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // Not "no-referrer": the browser would then send "Origin: null" on a plain form post, and Next refuses it.
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    }];
  },
};
