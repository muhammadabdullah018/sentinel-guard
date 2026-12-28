"use client";
import { useCallback, useEffect, useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { dayOf, percent } from "@/lib/format";
import type { Usage } from "@/lib/types";
import { Loading, Notice } from "./parts";

export function PrintButton() {
  return <button className="button button-primary print:hidden" onClick={() => window.print()}>Print or save as PDF</button>;
}

/** What this service did, counted by the database. A demonstration, not a test result. */
export function Activity() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const refresh = useCallback(() => load<Usage>("usage").then((u) => { setUsage(u); setProblem(null); }, (e) => setProblem(problemOf(e))), []);
  useEffect(() => { refresh(); }, [refresh]);
  const days = usage?.daily.filter((d) => d.calls) ?? [];
  const most = Math.max(1, ...days.map((d) => d.calls));
  return (
    <section aria-labelledby="activity" className="card p-6 lg:p-8">
      <h2 id="activity" className="text-heading">Activity of this service</h2>
      <p className="mt-2 max-w-[70ch] text-ink-2">Counted live from the Audit Log. It shows use, not quality: the test results are above.</p>
      {problem && <div className="mt-4"><Notice problem={problem} retry={refresh} /></div>}
      {!usage && !problem && <div className="mt-4"><Loading rows={3} /></div>}
      {usage && (
        <div className="mt-5 grid gap-8 lg:grid-cols-2">
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] content-start gap-x-6 text-small [&>*]:border-b [&>*]:border-line [&>*]:py-2.5">
            <dt>Scans this month</dt><dd className="number text-right font-bold">{usage.calls_this_month.toLocaleString("en")}</dd>
            <dt>Scans today</dt><dd className="number text-right font-bold">{usage.today.total}</dd>
            <dt>Suspicious or Malicious today</dt><dd className="number text-right font-bold">{usage.today.flagged}{usage.today.total > 0 && ` (${percent(usage.today.flagged / usage.today.total, 1)})`}</dd>
            <dt>Known phishing in today&apos;s live test, called Malicious</dt><dd className="number text-right font-bold">{usage.stream.caught} of {usage.stream.malicious}</dd>
            <dt>Safe messages in today&apos;s live test, called Malicious</dt><dd className="number text-right font-bold">{usage.stream.false_alarms} of {usage.stream.safe}</dd>
          </dl>
          <div>
            <h3 className="text-small">Scans per day, last 14 days</h3>
            {days.length ? (
              <ul className="mt-3 flex flex-col gap-2 text-small">
                {days.map((d) => (
                  <li key={d.day} className="grid grid-cols-[110px_minmax(0,1fr)_48px] items-center gap-3">
                    <span className="number text-ink-2">{dayOf(d.day)}</span><span className="bar h-3 rounded-full bg-accent" style={{ width: `${(d.calls / most) * 100}%` }} /><span className="number text-right">{d.calls}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-ink-2">No scans yet.</p>}
          </div>
        </div>
      )}
    </section>
  );
}
