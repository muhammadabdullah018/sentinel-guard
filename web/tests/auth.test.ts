import assert from "node:assert/strict";
import { test } from "node:test";
import { apiBase, cookieRules, detour, failureOf, failureText, orgOf, originOf } from "../app/auth/rules.ts";

const ORG = "3f2b8c1e-0a4d-4c55-9b7e-1d2c3b4a5f60";

test("only a real organisation id from app_metadata gives access", () => {
  assert.equal(orgOf({ app_metadata: { org_id: ORG } }), ORG);
  for (const org_id of [undefined, null, "", "demo", `${ORG} `, [ORG], 7]) assert.equal(orgOf({ app_metadata: { org_id } }), null);
  assert.equal(orgOf({ user_metadata: { org_id: ORG } } as never), null); // the user can write this one
  assert.equal(orgOf({}), null);
  assert.equal(orgOf(null), null);
});

test("a signed-out visitor sees the public site and the sign-in page only", () => {
  for (const path of ["/welcome", "/privacy", "/login", "/intro-gate.js", "/auth/github", "/auth/callback", "/api/scan"]) assert.equal(detour(path, "signed-out"), null);
  assert.equal(detour("/", "signed-out"), "/welcome");
  for (const path of ["/live", "/log", "/config", "/lab", "/no-access", "/nothing", "/authx"]) assert.equal(detour(path, "signed-out"), "/login");
});

test("an account without an organisation never reaches the dashboard", () => {
  for (const path of ["/", "/live", "/log", "/config", "/lab", "/login", "/nothing"]) assert.equal(detour(path, "guest"), "/no-access");
  for (const path of ["/no-access", "/welcome", "/auth/callback", "/api/scan"]) assert.equal(detour(path, "guest"), null);
});

test("an operator goes from the sign-in pages to the dashboard", () => {
  for (const path of ["/login", "/no-access"]) assert.equal(detour(path, "operator"), "/");
  for (const path of ["/", "/live", "/welcome"]) assert.equal(detour(path, "operator"), null);
});

test("the way back from GitHub keeps the host of the visitor", () => {
  assert.equal(originOf("localhost:3000"), "http://localhost:3000");
  assert.equal(originOf("127.0.0.1:3000"), "http://127.0.0.1:3000");
  assert.equal(originOf("sentinel.example"), "https://sentinel.example");
  assert.equal(originOf("localhost.evil.example"), "https://localhost.evil.example");
  for (const host of [null, "", "a b", "user@site.example", "site.example/path", "site.example?x"]) assert.equal(originOf(host), null);
});

test("session cookies are Secure everywhere but on this laptop", () => {
  assert.deepEqual(cookieRules("localhost:3000"), { sameSite: "lax", secure: false });
  for (const host of ["sentinel.example", "localhost.evil.example", null]) assert.equal(cookieRules(host).secure, true);
});

test("the scoring API is called over https, except on this laptop", () => {
  assert.equal(apiBase(undefined), "http://127.0.0.1:8000");
  assert.equal(apiBase("https://api.example/"), "https://api.example");
  for (const address of ["http://api.example", "http://127.0.0.1:8000@evil.example", "ftp://x", "api.example"]) assert.equal(apiBase(address), null);
});

test("only our own sentences are shown after a failed sign-in", () => {
  assert.match(failureText("github_cancelled")!, /cancelled/);
  for (const code of ["constructor", "<b>hello</b>", "", undefined, ["github_off"]]) assert.equal(failureText(code), null);
  const answer = (text: string) => failureOf(new URLSearchParams(text));
  assert.equal(answer("error=access_denied&error_description=anything"), "github_cancelled");
  assert.equal(answer("error=access_denied&error_code=signup_disabled"), "github_unknown");
  assert.equal(answer("error=server_error"), "github_failed");
  assert.equal(answer(""), "github_failed");
});
