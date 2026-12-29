import assert from "node:assert/strict";
import { test } from "node:test";
import { dangerOf, defang, defangLine, draw, glow, linksIn, readable, split, suspicious, whyOf } from "../lib/marks.ts";
import { scriptOf } from "../lib/format.ts";

const text = (pieces: { text: string }[]) => pieces.map((p) => p.text).join("");
const marked = (pieces: { text: string; reason?: number }[]) => pieces.filter((p) => p.reason !== undefined).map((p) => [p.text, p.reason]);

test("links are written so they cannot be clicked", () => {
  assert.equal(defang("go to https://a.test/x.html now"), "go to hxxps://a[.]test/x.html now");
  assert.equal(defang("www.a.test"), "www[.]a[.]test");
});

test("the danger is where the score came from", () => {
  const scan = (verdict: string | null, nlp_score: number | null, url_score: number | null) => dangerOf({ verdict, nlp_score, url_score });
  assert.deepEqual(scan("Malicious", 0.9, null), { words: true, links: false });
  assert.deepEqual(scan("Malicious", 0.9, 0.8), { words: true, links: true });
  assert.deepEqual(scan("Suspicious", 0.02, 0.97), { words: false, links: true }); // a link added to a harmless mail
  assert.deepEqual(scan("Malicious", 0.9, 0.05), { words: true, links: false });
  for (const verdict of ["Safe", null]) assert.deepEqual(scan(verdict, 0.9, 0.9), { words: false, links: false });
});

test("only the suspicious words or links are underlined, and no text is lost", () => {
  const message = "Hello Sam. Verify your account now! See you.\nOpen http://a.test/x today. Verify your bag. Bye";
  const hot = (words: boolean, links: boolean, reasons = ["verify your", "<URL>"]) => suspicious(message, reasons, { words, links }).filter((p) => p.hot).map((p) => p.text);
  assert.deepEqual(hot(true, false), ["Verify your"]); // once, and not the link
  assert.deepEqual(hot(false, true), ["hxxp://a[.]test/x"]);
  assert.deepEqual(hot(true, true), ["Verify your", "hxxp://a[.]test/x"]);
  assert.deepEqual(hot(false, false), []);
  assert.equal(text(suspicious(message, ["verify your"], { words: true, links: true })), defang(message));
});

test("a short message is never underlined as a whole", () => {
  const message = "Password will expire in 3 days. Click here to validate. Thank you, help desk";
  const hot = suspicious(message, ["password will expire", "click here to validate", "thank you help desk"], { words: true, links: false }).filter((p) => p.hot);
  assert.deepEqual(hot.map((p) => p.text), ["Password will expire"]);
  assert.deepEqual(suspicious("Pay now", ["pay now"], { words: true, links: false }).map((p) => p.hot), [true]); // the strongest is always shown
});

test("why: only what the models gave back, and links stay harmless", () => {
  const scan = { verdict: "Malicious", nlp_score: 0.95, url_score: 0.9, low_confidence: false, indicators: { text: ["verify your"], url: ["entropy"] } };
  const said = whyOf(scan, "Verify your account at http://a.test/x");
  assert.match(said, /wording reads like a scam.*Verify your.*raised/);
  assert.match(said, /the link looks random/);
  assert.doesNotMatch(whyOf({ ...scan, indicators: { text: ["account at"], url: [] } }, "account at http://a.test"), /http:/);
  assert.doesNotMatch(whyOf({ ...scan, indicators: { text: ["khanay lenhttp"], url: [] } }, "khanay lenhttp://a.test/x"), /hxxp/);
  assert.match(whyOf({ ...scan, verdict: "Suspicious", nlp_score: 0.01 }, "Hello", true), /^A link looks.*changed after it was sent/);
  assert.match(whyOf({ ...scan, verdict: "Safe", nlp_score: 0.01, url_score: null }, "Hello"), /no link/);
  assert.match(whyOf({ ...scan, verdict: null }, "Hello"), /not called Safe/);
});

test("samples come in random order, none twice before all were used", () => {
  const all = ["a", "b", "c", "d"];
  const bag: string[] = [];
  let last: string | undefined;
  for (let round = 0; round < 50; round++) {
    const seen = all.map(() => { const next = draw(bag, all, last); assert.notEqual(next, last); return (last = next); });
    assert.deepEqual([...seen].sort(), all);
  }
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

test("a link cannot hide behind invisible or wide letters", () => {
  for (const written of ["ht\u200btp://bad.test/login", "h\u00adttp://bad.test/login", "\uff48\uff54\uff54\uff50://bad.test/login", "http:/\u2060/bad.test/login",
    "ht\u0001tp://bad.test/login", "h\u{e0020}ttp://bad.test/login"]) {
    const message = `open ${written} today آپ`;
    assert.deepEqual(linksIn(message), ["http://bad.test/login"], written);
    assert.equal(defang(message), "open hxxp://bad[.]test/login today آپ");
    assert.deepEqual(split(message, ["<URL>"]).filter((p) => p.link), [{ text: "hxxp://bad[.]test/login", link: true, reason: 0 }]);
    assert.equal(text(split(message, ["today"])), "open hxxp://bad[.]test/login today آپ");
    assert.equal(defangLine(written), "hxxp://bad[.]test/login");
  }
  assert.deepEqual(linksIn("open ww\u200dw.bad.test/login"), ["www.bad.test/login"]);
  // Not a link for the API, but it still must not be shown as a working address.
  assert.equal(defang("a\u200bwww.bad.test"), "a\u200bwww[.]bad[.]test");
  // Only the link is cleaned. An Urdu word keeps its joiners.
  assert.equal(defang("می\u200cخواہم 1\uff0c http://a.test"), "می\u200cخواہم 1\uff0c hxxp://a[.]test");
});

test("a long message in another script is searched quickly", () => {
  const start = performance.now();
  split("\ufdfa".repeat(50_000), []);
  linksIn("ht\u200btp://a.test ".repeat(2_700));
  assert.ok(performance.now() - start < 1500, `${performance.now() - start} ms`);
});
