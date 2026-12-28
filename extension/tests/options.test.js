import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

// Just enough of a page and of Chrome to load options.js.
const nodes = {};
const element = (id) => (nodes[id] ??= {
  value: "", placeholder: "", textContent: "", attributes: {}, on: {}, focus() {},
  setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute(name) { delete this.attributes[name]; }, addEventListener(name, f) { this.on[name] = f; },
});
globalThis.document = { getElementById: element, querySelector: element };

const LOCAL = "http://localhost:8000", HOSTED = "https://scan.example.test";
let stored, granted, allow;
globalThis.chrome = {
  storage: { local: { get: async () => ({ ...stored }), set: async (v) => { Object.assign(stored, v); }, remove: async (k) => { delete stored[k]; } } },
  permissions: {
    request: async ({ origins }) => { if (allow) granted.push(...origins); return allow; },
    remove: async ({ origins }) => { granted = granted.filter((o) => !origins.includes(o)); return true; },
  },
};
await import("../options.js");
beforeEach(() => { stored = {}; granted = []; allow = true; });

async function save(service, key = "") {
  nodes.service.value = service;
  nodes.key.value = key;
  await nodes.form.on.submit({ preventDefault() {} });
}

test("the key alone can be saved, and the local service stays the default", async () => {
  await save(LOCAL, "sg_local");
  assert.deepEqual(stored, { service: LOCAL, key: "sg_local" });
  await save(`${LOCAL}/`);
  assert.equal(stored.key, "sg_local");
});

test("another address never gets the old key", async () => {
  stored = { key: "sg_local" }; // saved by version 1.0.0, which had no address
  await save(`${HOSTED}/health`);
  assert.deepEqual(stored, { service: HOSTED, key: "" });
  assert.match(nodes.note.textContent, /old key .* removed/);
  await save(HOSTED, "sg_hosted");
  assert.deepEqual(stored, { service: HOSTED, key: "sg_hosted" });
});

test("only the chosen site is allowed, and the old one is given back", async () => {
  await save(HOSTED, "sg_a");
  assert.deepEqual(granted, [`${HOSTED}/*`]);
  await save("https://other.example.test", "sg_b");
  assert.deepEqual(granted, ["https://other.example.test/*"]);
});

test("a refused permission, a bad address and a bad key change nothing", async () => {
  stored = { service: LOCAL, key: "sg_local" };
  await save("http://scan.example.test", "sg_a");
  assert.equal(nodes.service.attributes["aria-invalid"], "true");
  await save(HOSTED, "not a key");
  assert.equal(nodes.key.attributes["aria-invalid"], "true");
  allow = false;
  await save(HOSTED, "sg_a");
  assert.deepEqual(stored, { service: LOCAL, key: "sg_local" });
  assert.deepEqual(granted, []);
});
