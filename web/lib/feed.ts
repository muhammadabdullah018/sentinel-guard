import { PAKISTAN } from "./format.ts";
import type { ScanEvent } from "./types";

/** Adds events to the feed: each one once, newest first, at most `keep`. */
export function merge(feed: ScanEvent[], more: ScanEvent[], keep = 200): ScanEvent[] {
  const byId = new Map([...feed, ...more].map((e) => [e.event_id, e]));
  return [...byId.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.event_id < b.event_id ? 1 : -1)).slice(0, keep);
}

/** Milliseconds until midnight in Pakistan, when the counters start again (BR-15). */
export const untilTomorrow = (now: number) => 86_400_000 - ((now + PAKISTAN) % 86_400_000);
