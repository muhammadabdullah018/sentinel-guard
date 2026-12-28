import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { defang, scan } from "../scan.js";

const reply = (status, body, headers = {}) => async () => new Response(JSON.stringify(body), { status, headers });
const good = { verdict: "Safe", nlp_score: 0.1, url_score: null, composite_score: 0.1, indicators: { text: [], url: [] } };

test("a good answer gives the result", async () => {
  assert.equal((await scan("hi", "sg_x", reply(200, good))).result.verdict, "Safe");
});

test("only the local service is contacted, with the key in the header", async () => {
  let asked;
  await scan("hi", "sg_x", async (url, options) => { asked = { url, options }; return new Response(JSON.stringify(good)); });
  assert.equal(asked.url, "http://localhost:8000/scan");
  assert.equal(asked.options.headers["x-api-key"], "sg_x");
  assert.deepEqual(JSON.parse(asked.options.body), { message: "hi" });
});

test("no failure ever carries a verdict", async () => {
  const cases = [
    reply(503, { error_code: "analysis_unavailable", message: "The request could not be analysed." }), reply(401, {}), reply(500, null), reply(200, { nothing: 1 }),
    reply(429, { message: "This key has reached 60 scans a minute." }, { "retry-after": "12" }), async () => { throw new TypeError("offline"); }, async () => new Response("<html>"),
  ];
  for (const c of cases) {
    const answer = await scan("hi", "sg_x", c);
    assert.equal(answer.result, undefined);
    assert.ok(answer.problem.length > 10 && !/\bSafe\b/.test(answer.problem));
  }
  assert.match((await scan("hi", "sg_x", cases[4])).problem, /Wait 12 seconds/);
});

test("empty text and a missing key are caught before sending", async () => {
  const never = async () => assert.fail("sent");
  assert.ok((await scan("  ", "sg_x", never)).problem);
  assert.ok((await scan("hi", undefined, never)).options);
});

test("links cannot be clicked", () => {
  assert.equal(defang("see https://a.b.test/x.html"), "see hxxps://a[.]b[.]test/x.html");
});

test("pages never insert markup, and the permissions are the agreed ones", () => {
  const code = ["background.js", "panel.js", "options.js", "scan.js"].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.permissions, ["contextMenus", "storage", "sidePanel"]);
  assert.deepEqual(manifest.host_permissions, ["http://localhost:8000/*"]);
});

test("a link inside a link is defanged as well", () => {
  for (const link of ["http://http://evil.example/a", "www.http://evil.example/a", "http://a@http://evil.example/a", "http://a.test/http://evil.example/a"]) {
    assert.doesNotMatch(defang(link), /https?:\/\//i, link);
  }
});
