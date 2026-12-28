import assert from "node:assert/strict";
import { test } from "node:test";

// Just enough of a page and of Chrome to load panel.js.
const element = () => ({ hidden: false, textContent: "", dataset: {}, replaceChildren() {}, addEventListener() {}, querySelector: element });
const nodes = {};
globalThis.document = { getElementById: (id) => (nodes[id] ??= element()), createElement: element };

const session = {};
let listener;
let scans = 0;
let asked;
globalThis.chrome = {
  windows: { getCurrent: async () => ({ id: 1 }) },
  runtime: { openOptionsPage() {} },
  storage: {
    local: { get: async () => ({ service: "https://scan.example.test", key: "sg_x" }) },
    session: {
      get: async () => ({ ...session }), set: async (v) => { Object.assign(session, v); }, remove: async (keys) => { for (const k of [keys].flat()) delete session[k]; },
      onChanged: { addListener: (f) => { listener = f; } },
    },
  },
};
globalThis.fetch = async (url) => {
  scans++;
  asked = url;
  return new Response(JSON.stringify({ verdict: "Suspicious", nlp_score: 0.4, url_score: null, composite_score: 0.4, low_confidence: true, urls_truncated: false, language: "en", indicators: { text: [], url: [] } }));
};
const settle = () => new Promise((r) => setTimeout(r, 30));

test("a selection is scanned once, by its own window, and shown again without a new scan", async () => {
  session.request = { text: "hello", at: 1, windowId: 1 };
  await import("../panel.js");
  await settle();
  assert.equal(scans, 1);
  assert.equal(asked, "https://scan.example.test/scan");
  assert.equal(nodes.verdict.textContent, "Suspicious");
  assert.equal(session.request, undefined);

  listener({ request: { newValue: { text: "other window", at: 2, windowId: 7 } } });
  await settle();
  assert.equal(scans, 1);

  nodes.verdict.textContent = "";
  await import("../panel.js?again");
  await settle();
  assert.equal(scans, 1);
  assert.equal(nodes.verdict.textContent, "Suspicious");
});

test("after a failed scan the old verdict does not come back", async () => {
  const works = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("service is off"); };
  listener({ request: { newValue: { text: "second", at: 3, windowId: 1 } } });
  await settle();
  assert.equal(nodes.problem.hidden, false);
  assert.equal(session.last, undefined);
  globalThis.fetch = works;
});
