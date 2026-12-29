import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { merge, untilTomorrow } from "../lib/feed.ts";
import { dateOf, dayOf, timeOf } from "../lib/format.ts";
import type { ScanEvent } from "../lib/types.ts";

const e = (id: string, at: string) => ({ event_id: id, created_at: at }) as ScanEvent;

test("an event that arrives during a reload is neither lost nor doubled", () => {
  const live = [e("b", "2026-12-28T10:00:02+00:00"), e("a", "2026-12-28T10:00:01+00:00")];
  const loaded = [e("a", "2026-12-28T10:00:01Z")];
  assert.deepEqual(merge(live, loaded).map((x) => x.event_id), ["b", "a"]);
});

test("the feed keeps the newest events only", () => {
  const many = Array.from({ length: 5 }, (_, i) => e(String(i), `2026-12-28T10:00:0${i}Z`));
  assert.deepEqual(merge([], many, 2).map((x) => x.event_id), ["4", "3"]);
});

test("days and times are those of Pakistan", () => {
  assert.equal(untilTomorrow(Date.parse("2026-12-28T18:59:59Z")), 1000);
  assert.equal(untilTomorrow(Date.parse("2026-12-28T19:00:00Z")), 86_400_000);
  assert.equal(timeOf("2026-12-28T19:30:05Z"), "00:30:05");
  assert.equal(dateOf("2026-12-28T19:30:05Z"), "2026-12-29");
  assert.match(dayOf("2026-12-28T19:30:05Z"), /^29 Dec 2026$/);
});

test("the released report has every part Model Lab reads", { skip: !existsSync("../models/report.json") }, () => {
  const r = JSON.parse(readFileSync("../models/report.json", "utf8"));
  assert.ok(r.text_model.kind && r.text_model.vocabulary > 0);
  assert.ok(r.datasets.find((d: { id: string }) => d.id === "commoncrawl").rows_out > 0);
  assert.ok(r.reports.selection.text_candidates[r.text_model.kind].val_pr_auc > 0);
  assert.ok(r.reports.url.shortcut_check.https && r.reports.langid.train_rows && r.reports.data.text["ur/1"].test > 0);
  if (r.evaluation) {
    const t = r.evaluation;
    for (const m of [t.composite, t.text.models[t.text.selected], t.url.models[t.url.selected], ...Object.values(t.by_language)] as { ci95: Record<string, number[]> }[]) assert.equal(m.ci95.recall.length, 2);
    assert.ok(t.text.calibration.length && t.newest_links.all.n > 0 && t.errors.false_negatives.by_length && r.robustness.original.links > 0);
  }
});
