import type { Metadata } from "next";
import { Activity, PrintButton } from "@/components/activity-report";
import { PageHead } from "@/components/parts";
import { LANGUAGES } from "@/lib/format";
import status from "@/lib/status.json";
import v1 from "../../../../ml/reports/evaluation_v1.json";
import v2 from "../../../../ml/reports/evaluation_v2.json";
import tricks1 from "../../../../ml/reports/robustness_v1.json";
import tricks2 from "../../../../ml/reports/robustness_v2.json";
import manifest from "../../../../models/manifest.json";

export const metadata: Metadata = { title: "Reports" };

const pct = (value: number) => `${(value * 100).toFixed(2)}%`;

// Every number comes from the report files. "better" says which direction is good.
const MEASURES: { name: string; plain: string; old: number; now: number; better: "high" | "low" }[] = [
  { name: "Accuracy", plain: "All answers that were right", old: v1.composite.accuracy, now: v2.composite.accuracy, better: "high" },
  { name: "Precision", plain: "Called Malicious, and really a scam", old: v1.composite.precision, now: v2.composite.precision, better: "high" },
  { name: "Recall", plain: "Scams that were caught", old: v1.composite.recall, now: v2.composite.recall, better: "high" },
  { name: "False alarms", plain: "Safe messages called Malicious", old: v1.composite.fpr, now: v2.composite.fpr, better: "low" },
  { name: "Recall under tricks", plain: "Scams caught when they are disguised", old: tricks1.overall_recall, now: tricks2.overall_recall, better: "high" },
  ...(["en", "ur", "roman_ur", "ar"] as const).map((l) => ({
    name: `Recall, ${LANGUAGES[l]}`, plain: `${v2.by_language[l].positives} scams in the test`, old: v1.by_language[l].recall, now: v2.by_language[l].recall, better: "high" as const,
  })),
];

export default function Page() {
  const { done, partly, missing } = status.requirements;
  const all = done + partly + missing;
  const checks = [...Object.entries(manifest.release_checks), [`second member: ${manifest.second_member_approval}`, manifest.second_member_approval.startsWith("approved")] as const];
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-8 p-6 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <PageHead title="Reports">What the project does, how well it was measured, and what is still missing.</PageHead>
        <PrintButton />
      </header>

      <section aria-labelledby="progress" className="card p-6 lg:p-8">
        <h2 id="progress" className="text-heading">Done and not done</h2>
        <p className="mt-2 max-w-[70ch] text-ink-2">{all} requirements of the SRS (version 1.3) were checked against the code on {status.counted}. Each counts the same, whatever its size.</p>
        <div className="mt-5 flex h-4 gap-1" role="img" aria-label={`${done} done, ${partly} partly done, ${missing} missing`}>
          <span className="bar rounded-sheet bg-safe" style={{ flexGrow: done }} /><span className="bar rounded-sheet bg-suspicious" style={{ flexGrow: partly }} /><span className="bar min-w-2 rounded-sheet bg-malicious" style={{ flexGrow: missing }} />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <List name="Done" count={done} all={all} colour="text-safe" items={status.done} />
          <List name="Partly done" count={partly} all={all} colour="text-suspicious" items={status.partly} />
          <List name="Missing" count={missing} all={all} colour="text-malicious" items={status.missing} />
        </div>
      </section>

      <section aria-labelledby="versions" className="card p-6 lg:p-8">
        <h2 id="versions" className="text-heading">Version 1 against version 2</h2>
        <p className="mt-2 max-w-[70ch] text-ink-2">Both were tested once, on the same {v2.composite.n.toLocaleString("en")} messages. The models are the same. Version 2 combines their scores in a better way.</p>
        <div className="mt-5 overflow-x-auto" data-lenis-prevent-horizontal>
          <table className="w-full min-w-[620px] text-small">
            <thead><tr className="border-b border-line text-left [&>th]:py-2 [&>th]:pe-4"><th scope="col">Measure</th><th scope="col">Version 1</th><th scope="col">Version 2</th><th scope="col">Change</th><th scope="col" className="w-[30%]"><span className="sr-only">Picture</span></th></tr></thead>
            <tbody>
              {MEASURES.map((m) => {
                const change = (m.now - m.old) * 100;
                const good = m.better === "high" ? change >= 0 : change <= 0;
                return (
                  <tr key={m.name} className="row border-b border-line last:border-0 [&>*]:py-2.5 [&>*]:pe-4">
                    <th scope="row" className="ps-3 text-left font-normal"><span className="block font-bold">{m.name}</span><span className="text-caption text-ink-2">{m.plain}</span></th>
                    <td className="number">{pct(m.old)}</td><td className="number font-bold">{pct(m.now)}</td>
                    <td className={`number ${good ? "text-safe" : "text-malicious"}`}>{change > 0 ? "+" : "\u2212"}{Math.abs(change).toFixed(2)}<span className="block font-text text-caption">{good ? "better" : "worse"}</span></td>
                    <td aria-hidden="true"><span className="flex flex-col gap-1"><span className="bar h-1.5 rounded-full bg-edge" style={{ width: `${Math.max(1, m.old * 100)}%` }} /><span className="bar h-1.5 rounded-full bg-accent" style={{ width: `${Math.max(1, m.now * 100)}%` }} /></span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="release" className="card p-6 lg:p-8">
        <h2 id="release" className="text-heading">May version 2 be released?</h2>
        <p className="mt-2 max-w-[70ch] text-ink-2">Rule FR-77 of the SRS has these conditions. One is missed by a very small margin, so version 2 is released as a recorded exception.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {checks.map(([name, met]) => (
            <li key={name} className={`flex items-start gap-3 rounded-control p-4 text-small ${met ? "bg-safe-tint" : "bg-malicious-tint"}`}>
              <strong className={`shrink-0 ${met ? "text-safe" : "text-malicious"}`}>{met ? "Met" : "Missed"}</strong><span>{name.charAt(0).toUpperCase() + name.slice(1)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-small">Recall under tricks fell by {((tricks1.overall_recall - tricks2.overall_recall) * 100).toFixed(2)} points. The rule allows 2.00.</p>
      </section>

      <Activity />
    </div>
  );
}

function List({ name, count, all, colour, items }: { name: string; count: number; all: number; colour: string; items: string[] }) {
  return (
    <div>
      <h3 className={`text-lead ${colour}`}>{name}: <span className="number">{count}</span> <span className="text-small font-normal text-ink-2">of {all}</span></h3>
      <ul className="mt-3 flex flex-col gap-2 text-small">{items.map((i) => <li key={i} className="border-s-2 border-line ps-3">{i}</li>)}</ul>
    </div>
  );
}
