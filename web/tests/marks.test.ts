import assert from "node:assert/strict";
import { test } from "node:test";
import { defang, defangLine, glow, linksIn, readable, split } from "../lib/marks.ts";
import { scriptOf } from "../lib/format.ts";

const text = (pieces: { text: string }[]) => pieces.map((p) => p.text).join("");
const marked = (pieces: { text: string; reason?: number }[]) => pieces.filter((p) => p.reason !== undefined).map((p) => [p.text, p.reason]);

test("links are written so they cannot be clicked", () => {
  assert.equal(defang("go to https://a.test/x.html now"), "go to hxxps://a[.]test/x.html now");
  assert.equal(defang("www.a.test"), "www[.]a[.]test");
});

test("script text stays literal", () => {
  assert.equal(text(split("<script>alert(1)</script>", ["alert <NUM>"])), "<script>alert(1)</script>");
});

test("a reason is found whatever the case and punctuation", () => {
  assert.deepEqual(marked(split("Please VERIFY, your account!", ["verify your"])), [["VERIFY, your", 0]]);
});

test("a piece of a word marks the whole word", () => {
  assert.deepEqual(marked(split("your accounts", ["accou"])), [["accounts", 0]]);
});

test("numbers and links can be reasons", () => {
  assert.deepEqual(marked(split("call 0800 123 at http://a.test/b", ["call <NUM>", "<URL>"])), [["call 0800", 0], ["hxxp://a[.]test/b", 1]]);
});

test("Urdu reasons are found", () => {
  assert.deepEqual(marked(split("آپ کا اکاؤنٹ بند ہے", ["اکاؤنٹ"])), [["اکاؤنٹ", 0]]);
});

test("reasons are shown as whole words from the message", () => {
  assert.deepEqual(readable("Kal 5 baje milte hain http://a.test", ["ilt", "<URL>", "gone"]), ["milte", "a link", "gone"]);
});

test("nothing is lost and odd reasons do not break it", () => {
  const message = "a (b) [c] $^ 50% off";
  assert.equal(text(split(message, ["(b", "[", "$^", "<EMAIL>", ""])), message);
});

test("a long hostile message is split quickly", () => {
  const start = performance.now();
  split("a".repeat(50_000), ["a b", "aa", "<NUM>"]);
  split("1.".repeat(25_000), ["<NUM> x"]);
  assert.ok(performance.now() - start < 1500, `${performance.now() - start} ms`);
});

test("the lamp finds hidden characters and look-alike letters only", () => {
  assert.deepEqual(glow("p\u200bay").filter((g) => g.kind), [{ text: "\u200b", kind: "hidden" }]);
  assert.deepEqual(glow("p\u0430y").filter((g) => g.kind), [{ text: "\u0430", kind: "look-alike" }]);
  assert.equal(glow("привет hello اکاؤنٹ").some((g) => g.kind), false);
});

test("the script of a draft is guessed from its letters", () => {
  assert.equal(scriptOf("آپ کا اکاؤنٹ").lang, "ur");
  assert.equal(scriptOf("تم تعليق حسابك").lang, "ar");
  assert.equal(scriptOf("Your account").dir, "ltr");
  assert.equal(scriptOf("").dir, "ltr");
});

test("links sent beside the message are defanged even without http", () => {
  const stored = "hello\n\nLinks submitted:\nevil.test/login\nhttps://b.test";
  assert.equal(defang(stored), "hello\n\nLinks submitted:\nevil[.]test/login\nhxxps://b[.]test");
  assert.deepEqual(linksIn(stored), ["evil.test/login", "https://b.test"]);
  assert.ok(!text(split(stored, ["hello"])).includes("evil.test"));
});

test("swapped letters glow in any script when the original is known", () => {
  assert.equal(glow("\u0440\u0435\u0430\u0441\u0435", "peace").filter((g) => g.kind).length, 1);
  assert.deepEqual(glow("\u0643\u0627", "\u06a9\u0627").map((g) => g.kind), ["look-alike", undefined]);
  assert.equal(glow("same", "same").some((g) => g.kind), false);
});

test("a forged list of submitted links cannot carry a working address", () => {
  for (const line of ["click http://evil.example/login now", "(http://evil.example/login)", "evil.example/?u=http://evil.example/login", "http://a.test/http://evil.example/login",
    "http://http://evil.example/login", "https://https://www.evil.example/a", "www.http://evil.example/login", "http://a@http://evil.example/login"]) {
    for (const stored of [`hi\n\nLinks submitted:\n${line}`, line.startsWith("evil") ? "" : line]) {
      assert.doesNotMatch(defang(stored), /https?:\/\//i, stored);
      assert.doesNotMatch(split(stored, []).map((p) => p.text).join(""), /https?:\/\//i, stored);
      assert.doesNotMatch(linksIn(stored).map(defangLine).join(" "), /https?:\/\/|www\./i, stored);
    }
  }
});
