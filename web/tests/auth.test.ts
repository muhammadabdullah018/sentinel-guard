import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  accountErrors, apiBase, cookieRules, detour, emailProblem, failureOf, failureText, isQuiet, linkFailureOf, mailLinkOf, mayCall, orgInToken, orgOf, originOf,
  passwordHint, passwordProblem, signInErrors, signUpStateOf,
} from "../app/auth/rules.ts";

const ORG = "3f2b8c1e-0a4d-4c55-9b7e-1d2c3b4a5f60";

test("only a real organisation id from app_metadata gives access", () => {
  assert.equal(orgOf({ app_metadata: { org_id: ORG } }), ORG);
  for (const org_id of [undefined, null, "", "demo", `${ORG} `, [ORG], 7]) assert.equal(orgOf({ app_metadata: { org_id } }), null);
  assert.equal(orgOf({ user_metadata: { org_id: ORG } } as never), null); // the user can write this one
  assert.equal(orgOf({}), null);
  assert.equal(orgOf(null), null);
});

test("the open account may look and scan, but not take the key or change the rules", () => {
  const open = { app_metadata: { org_id: ORG, view_only: true } };
  for (const call of ["PUT settings", "GET keys/active", "POST keys/regenerate"]) {
    assert.equal(mayCall(open, call), false, call);
    assert.equal(mayCall({ app_metadata: { org_id: ORG } }, call), true, call);
  }
  for (const call of ["POST scan", "GET events", "GET settings", "GET usage"]) assert.equal(mayCall(open, call), true, call);
});

test("a signed-out visitor sees the public site and the sign-in page only", () => {
  for (const path of ["/welcome", "/product", "/privacy", "/login", "/signup", "/intro-gate.js", "/auth/github", "/auth/callback", "/auth/confirm", "/auth/forgot", "/auth/reset", "/api/scan"]) assert.equal(detour(path, "signed-out"), null);
  assert.equal(detour("/", "signed-out"), "/welcome");
  for (const path of ["/live", "/log", "/mail", "/reports", "/config", "/lab", "/no-access"]) assert.equal(detour(path, "signed-out"), "/login");
});

test("a wrong address reaches the not-found page, and no spelling of a dashboard page does", () => {
  for (const path of ["/nope", "/authx", "/signup/x", "/robots.txt", "/logs", "/live-old"]) for (const visitor of ["signed-out", "guest", "operator"] as const) assert.equal(detour(path, visitor), null, path);
  const pages = readdirSync(new URL("../app/(desk)", import.meta.url), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `/${e.name}`);
  assert.ok(pages.length > 3);
  for (const page of pages) for (const path of [page, `${page}/x`, `${page}.rsc`, page.toUpperCase(), page.replace("l", "%6c").replace("c", "%63"), `/${page}`, `${page};a`]) {
    assert.equal(detour(path, "signed-out"), "/login", path);
    assert.equal(detour(path, "guest"), "/no-access", path);
  }
});

test("an account without an organisation never reaches the dashboard", () => {
  for (const path of ["/", "/live", "/log", "/mail", "/reports", "/config", "/lab", "/login", "/signup"]) assert.equal(detour(path, "guest"), "/no-access");
  for (const path of ["/no-access", "/welcome", "/product", "/auth/callback", "/auth/reset", "/api/scan"]) assert.equal(detour(path, "guest"), null);
});

test("an operator goes from the sign-in pages to the dashboard", () => {
  for (const path of ["/login", "/signup", "/no-access"]) assert.equal(detour(path, "operator"), "/");
  for (const path of ["/", "/live", "/welcome", "/auth/reset"]) assert.equal(detour(path, "operator"), null);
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
  assert.equal(apiBase("https://api.example", "http://scoring.internal/"), "http://scoring.internal"); // Vercel's own address wins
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

test("files need no session check, pages always do", () => {
  const [, pattern] = readFileSync(new URL("../middleware.ts", import.meta.url), "utf8").match(/matcher: \["(.+)"\]/)!;
  const checked = new RegExp(`^${pattern}$`);
  for (const path of ["/metal/hero.webp", "/_next/static/media/font.woff2", "/intro-gate.js", "/icon.svg"]) assert.equal(checked.test(path), false, path);
  for (const path of ["/", "/live", "/log", "/lab", "/config", "/metal", "/login", "/signup", "/auth/confirm", "/api/scan"]) assert.equal(checked.test(path), true, path);
});

test("sign-up is open only when Supabase says so", () => {
  const settings = (disable_signup: unknown, email: unknown = true) => ({ status: 200, settings: { disable_signup, external: { email } } });
  assert.equal(signUpStateOf(settings(false)), "open");
  assert.equal(signUpStateOf(settings(true)), "closed");
  assert.equal(signUpStateOf(settings(false, false)), "closed");
  assert.equal(signUpStateOf({ status: 404 }), "hosted"); // the local stand-in has no settings
  for (const answer of [null, { status: 500 }, { status: 200 }, { status: 200, settings: {} }, settings("false")]) assert.equal(signUpStateOf(answer), "unknown");
});

test("an address is checked before it is sent", () => {
  for (const email of ["a@b.pk", "first.last+tag@mail.example.com"]) assert.equal(emailProblem(email), undefined);
  assert.match(emailProblem("")!, /Enter/);
  for (const email of ["a", "a@b", "a b@c.pk", "a@@b.pk", `${"a".repeat(250)}@b.pk`]) assert.match(emailProblem(email)!, /name@example.com/);
});

test("a new password is long, varied and not the address", () => {
  assert.equal(passwordProblem("copper kite lantern"), undefined);
  assert.equal(passwordProblem("abcdefghijkl"), undefined);
  assert.match(passwordProblem("")!, /Choose/);
  assert.match(passwordProblem("abcdefghijk")!, /at least 12/);
  assert.match(passwordProblem("\u{1F511}".repeat(6))!, /at least 12/); // counted as people count, not in code units
  assert.match(passwordProblem("aaaaaaaaaaaaaaaa")!, /repeats/);
  assert.match(passwordProblem("Operator@Site.example", "operator@site.example")!, /email/);
  assert.equal(passwordProblem("abcdefgh".repeat(9)), undefined); // 72 bytes
  assert.match(passwordProblem("abcdefgh".repeat(9) + "i")!, /too long/);
});

test("the hint counts down, then speaks about length and variety", () => {
  assert.match(passwordHint(""), /At least 12/);
  assert.equal(passwordHint("abc"), "9 more characters.");
  assert.equal(passwordHint("abcdefghijk"), "One more character.");
  assert.match(passwordHint("aaaaaaaaaaaa"), /repeats/);
  assert.match(passwordHint("abcdefghijkl"), /harder to guess/);
  assert.equal(passwordHint("copper kite lantern"), "Long enough, and varied.");
});

test("sign-up never says that an address has an account", () => {
  for (const code of ["user_already_exists", "email_exists", "user_not_found", "over_email_send_rate_limit", "email_address_not_authorized"]) assert.equal(isQuiet({ code }), true);
  for (const code of ["weak_password", "over_request_rate_limit", "signup_disabled", undefined]) assert.equal(isQuiet({ code }), false);
});

test("faults of the account service become our own sentences", () => {
  assert.match(accountErrors({ status: 422, code: "weak_password" }).password!, /too easy/);
  assert.match(accountErrors({ status: 422, code: "signup_disabled" }).form!, /closed/);
  assert.match(accountErrors({ status: 429, code: "over_request_rate_limit" }).form!, /Too many/);
  for (const fault of [{}, { status: 500 }, { status: 404 }, { status: 400, code: "constructor" }]) assert.match(accountErrors(fault).form!, /did not answer/);
  assert.match(signInErrors({ status: 400, code: "invalid_credentials" }).form!, /do not match/);
  assert.match(signInErrors({ status: 400, code: "email_not_confirmed" }).form!, /Confirm/);
  assert.match(signInErrors({ status: 429 }).form!, /Too many/);
  assert.match(signInErrors({ status: 503 }).form!, /did not answer/);
});

test("only sign-up and password links are followed, and a bad link has a fixed answer", () => {
  assert.deepEqual(["email", "signup", "recovery", "invite", "email_change", "", null].map(mailLinkOf), ["email", "signup", "recovery", null, null, null, null]);
  assert.equal(linkFailureOf(403), "link_expired");
  assert.equal(linkFailureOf(503), "link_failed");
  assert.equal(linkFailureOf(undefined), "link_failed");
  assert.match(failureText("link_expired")!, /expired/);
});

test("the organisation in a token is read for comparison, and a broken token has none", () => {
  const token = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;
  assert.equal(orgInToken(token({ app_metadata: { org_id: ORG }, name: "حماس???>>>" })), ORG);
  assert.equal(orgInToken(token({ app_metadata: {} })), null);
  for (const broken of [undefined, "", "x", "x.%%%.y"]) assert.equal(orgInToken(broken), null);
});
