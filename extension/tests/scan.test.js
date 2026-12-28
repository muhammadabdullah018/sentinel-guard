import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { defang, scan, serviceOrigin } from "../scan.js";

const reply = (status, body, headers = {}) => async () => new Response(JSON.stringify(body), { status, headers });
const good = { verdict: "Safe", nlp_score: 0.1, url_score: null, composite_score: 0.1, indicators: { text: [], url: [] } };

test("a good answer gives the result", async () => {
  assert.equal((await scan("hi", { key: "sg_x" }, reply(200, good))).result.verdict, "Safe");
});

test("the local service is the default, with the key in the header and no redirects", async () => {
  let asked;
  await scan("hi", { key: "sg_x" }, async (url, options) => { asked = { url, options }; return new Response(JSON.stringify(good)); });
  assert.equal(asked.url, "http://localhost:8000/scan");
  assert.equal(asked.options.headers["x-api-key"], "sg_x");
  assert.deepEqual(JSON.parse(asked.options.body), { message: "hi" });
  assert.equal(asked.options.redirect, "error");
});

test("the saved address is used, and a sleeping host gets more than a minute", async (t) => {
  let asked;
  const seconds = t.mock.method(AbortSignal, "timeout").mock;
  await scan("hi", { service: "https://scan.example.test", key: "sg_x" }, async (url) => { asked = url; return new Response(JSON.stringify(good)); });
  assert.equal(asked, "https://scan.example.test/scan");
  assert.ok(seconds.calls[0].arguments[0] > 60_000);
});

test("only https sites, and this computer with a port, can be the service", () => {
  const accepted = {
    "https://scan.example.test": "https://scan.example.test", " https://scan.example.test/health?a=1#b ": "https://scan.example.test", "https://scan.example.test:8443/": "https://scan.example.test:8443",
    "http://localhost:8000": "http://localhost:8000", "http://127.0.0.1:9000/scan": "http://127.0.0.1:9000",
  };
  for (const [typed, origin] of Object.entries(accepted)) assert.equal(serviceOrigin(typed), origin, typed);
  const refused = [
    "", "scan.example.test", "localhost:8000", "http://scan.example.test", "http://scan.example.test:8000", "http://localhost", "http://localhost:80", "http://localhost.example.test:8000", "http://192.168.1.5:8000",
    "https://me:secret@scan.example.test", "https://scan.example.test@evil.example", "https://*/", "https://*.example.test", "https://%2a.example.test", "ftp://localhost:8000", "file:///c:/", "javascript:alert(1)", "chrome-extension://abc",
  ];
  for (const typed of refused) assert.equal(serviceOrigin(typed), null, typed);
});

test("no failure ever carries a verdict", async () => {
  const cases = [
    reply(503, { error_code: "analysis_unavailable", message: "The request could not be analysed." }), reply(401, {}), reply(500, null), reply(200, { nothing: 1 }),
    reply(200, { verdict: "Safe" }), reply(200, { ...good, composite_score: "0.1" }), reply(200, { ...good, indicators: { text: [{}], url: [] } }), async () => { throw new DOMException("late", "TimeoutError"); },
    async () => { throw new TypeError("offline"); }, async () => new Response("<html>"),
  ];
  for (const c of cases) {
    for (const service of [undefined, "https://scan.example.test"]) {
      const answer = await scan("hi", { service, key: "sg_x" }, c);
      assert.equal(answer.result, undefined);
      assert.ok(answer.problem.length > 10 && !/\bSafe\b/.test(answer.problem));
    }
  }
  const limited = reply(429, { message: "This key has reached 60 scans a minute." }, { "retry-after": "12" });
  assert.match((await scan("hi", { key: "sg_x" }, limited)).problem, /Wait 12 seconds/);
});

test("empty text and a missing key are caught before sending", async () => {
  const never = async () => assert.fail("sent");
  assert.ok((await scan("  ", { key: "sg_x" }, never)).problem);
  assert.ok((await scan("hi", {}, never)).options);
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
  assert.deepEqual(manifest.optional_host_permissions, ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"]);
  assert.match(manifest.content_security_policy.extension_pages, /default-src 'none'.*connect-src https: http:\/\/localhost:\* http:\/\/127\.0\.0\.1:\*;/);
});

test("a link inside a link is defanged as well", () => {
  for (const link of ["http://http://evil.example/a", "www.http://evil.example/a", "http://a@http://evil.example/a", "http://a.test/http://evil.example/a"]) {
    assert.doesNotMatch(defang(link), /https?:\/\//i, link);
  }
});
