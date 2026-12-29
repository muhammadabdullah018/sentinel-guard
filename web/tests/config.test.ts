import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const NAMES = ["SENTINEL_ENV_FILE", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SENTINEL_API", "VERCEL"];
let run = 0;

/** Loads the settings again with only these values set. Without a file name it points at a file that does not exist. */
async function load(values: Record<string, string>) {
  for (const name of NAMES) delete process.env[name];
  Object.assign(process.env, { SENTINEL_ENV_FILE: "no-such-file", ...values });
  return (await import(`../next.config.mjs?${run++}`)).default.env;
}

const HOST = { VERCEL: "1", SUPABASE_URL: "https://db.example", SUPABASE_PUBLISHABLE_KEY: "public" };

test("without a file the two public values come from the host", async () => {
  assert.deepEqual(await load({ ...HOST, SENTINEL_API: "https://api.example" }), { SUPABASE_URL: "https://db.example", SUPABASE_PUBLISHABLE_KEY: "public" });
});

test("the shared file wins, and nothing else in it is used", async () => {
  const name = "config-test-settings.txt";
  const file = resolve("..", name);
  writeFileSync(file, "SUPABASE_URL=http://file.example\nSUPABASE_PUBLISHABLE_KEY=\nDATABASE_URL=private\n");
  try {
    assert.deepEqual(await load({ SENTINEL_ENV_FILE: name, SUPABASE_URL: "http://shell.example", SUPABASE_PUBLISHABLE_KEY: "shell" }),
      { SUPABASE_URL: "http://file.example", SUPABASE_PUBLISHABLE_KEY: "shell" });
  } finally {
    rmSync(file);
  }
});

test("a local build works without any setting, a Vercel build does not", async () => {
  assert.deepEqual(await load({}), { SUPABASE_URL: "", SUPABASE_PUBLISHABLE_KEY: "" });
  await assert.rejects(load({ VERCEL: "1" }), /missing SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY\./);
  assert.equal((await load(HOST)).SUPABASE_URL, "https://db.example"); // the scoring service is bound later
  await assert.rejects(load({ ...HOST, SENTINEL_API: "http://api.example" }), /SENTINEL_API must start with https/);
});
