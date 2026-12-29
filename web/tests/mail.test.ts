import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { appPassword, closing, kindOf, newsOf, oneLine, STEPS, subjectOf, waitingText, WARNINGS } from "../lib/mail.ts";
import type { MailItem, MailState } from "../lib/types.ts";

const mail = (m: Partial<MailItem> = {}) => ({ mail_id: "a", subject: "Hello", test_kind: "phishing", verdict: null, place: "inbox", steps: [], ...m }) as MailItem;
const state = (s: Partial<MailState> = {}) => ({ mailbox: "gmail", running: true, waiting_for: "a", items: [mail()], ...s }) as MailState;

test("a subject is one short line without a working link", () => {
  assert.equal(oneLine("Pay now\r\n http://evil.test/a"), "Pay now hxxp://evil[.]test/a");
  assert.equal(oneLine("x".repeat(9000), 50).length, 50);
  assert.equal(subjectOf(mail({ subject: " \n " })), "(no subject)");
});

test("the kind of a test mail is not told before the verdict", () => {
  assert.equal(kindOf(mail()), "Test mail");
  assert.equal(kindOf(mail({ verdict: "Malicious" })), "Test mail: phishing");
  assert.equal(kindOf(mail({ verdict: "Suspicious", test_kind: "changed" })), "Test mail: changed on the way");
  assert.equal(kindOf(mail({ test_kind: null })), "Real mail");
});

test("only the mail the sender waits for is reported as closed", () => {
  assert.equal(closing("a", state()), "a");
  assert.equal(closing("b", state()), null);
  assert.equal(closing(null, state({ waiting_for: null })), null);
  assert.equal(closing("a", null), null);
});

test("the waiting line names Gmail only when Gmail is used", () => {
  assert.equal(waitingText(state(), "a"), "The next test mail comes when you close this one, or open it in Gmail, or on its own after 10 seconds.");
  assert.equal(waitingText(state({ mailbox: "practice" }), "a"), "The next test mail comes when you close this one, or on its own after 10 seconds.");
  assert.match(waitingText(state(), null)!, /on its own/);
  assert.equal(waitingText(state({ running: false }), "a"), null);
  assert.equal(waitingText(state({ waiting_for: null }), "a"), null);
});

test("only something that looks like an app password is sent", () => {
  assert.equal(appPassword(" abcd efgh ijkl mnop "), "abcdefghijklmnop");
  for (const wrong of ["", "MyPassword123!", "abcd efgh ijkl", "abcdefghijklmnopq"]) assert.equal(appPassword(wrong), null);
});

test("news tells the newest change once, and never calls an unchecked mail Safe", () => {
  const before = state();
  assert.equal(newsOf(null, before), null);
  assert.equal(newsOf(before, state()), null);
  assert.equal(newsOf(before, state({ items: [mail({ verdict: "Malicious", place: "spam" })] })), "Malicious, now in Spam: Hello");
  assert.equal(newsOf(before, state({ items: [mail({ mail_id: "b" }), mail()] })), "Not checked yet, now in Inbox: Hello");
  const failed = mail({ steps: [{ at: "", step: "failed", note: "" }], place: "spam" });
  assert.equal(newsOf(before, state({ items: [failed] })), "Not checked, now in Spam: Hello");
  assert.equal(newsOf(before, state({ running: false })), "Mail Guard has stopped.");
  assert.equal(newsOf(state({ mailbox: "practice" }), state({ address: "a@b.test" })), "Gmail is connected: a@b.test");
});

test("every warning and step of the contract has words", () => {
  const contract = readFileSync(new URL("../../docs/MAIL-GUARD.md", import.meta.url), "utf8");
  const listed = (field: string) => [...contract.split("```ts")[1].match(new RegExp(`${field}[^\\n]*`))![0].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(listed("warnings: ").sort(), Object.keys(WARNINGS).sort());
  assert.deepEqual(listed("steps: ").sort(), Object.keys(STEPS).sort());
});
