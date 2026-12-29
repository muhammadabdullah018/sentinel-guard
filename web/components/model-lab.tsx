"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { LANGUAGES, percent, script } from "@/lib/format";
import { MODEL_NAMES, RELEASE_NOTES, type Metrics, type Report } from "@/lib/lab";
import { Bars, Intervals, Matrix, Reliability, type Range } from "./charts";
import { EvasionLab } from "./evasion-lab";
import { Explore } from "./explore";
import { Loading, Notice } from "./parts";
import { ScanDesk, type Sample } from "./scan-desk";

const CHAPTERS = [["try", "Try it"], ["explore", "How good is it?"], ["evasion", "Fool it"], ["training", "How it works"], ["data", "What it learned from"], ["winner", "Which model won"], ["results", "All results"], ["fails", "Where it fails"]] as const;
const Here = createContext("try");
const SPLITS = [["train", "Training"], ["val", "Validation"], ["test", "Test"]] as const;
const count = (n: number) => n.toLocaleString("en");

function range(name: string, m: Metrics, key: "recall" | "fpr" | "accuracy", n: number): Range {
  const value = m[key] ?? 0;
  const [low, high] = m.ci95?.[key] ?? [value, value];
  return { name, value, low, high, n };
}

export function ModelLab({ samples }: { samples: Sample[] }) {
  const [report, setReport] = useState<Report | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [here, setHere] = useState("try");
  const refresh = useCallback(() => { setProblem(null); load<Report>("lab/report").then(setReport, (e) => setProblem(problemOf(e))); }, []);
  useEffect(refresh, [refresh]);
  // The address names the open tab, so a link to one of them works, and so do back and forward.
  useEffect(() => {
    const follow = () => { const id = location.hash.slice(1); if (CHAPTERS.some(([c]) => c === id)) setHere(id); };
    follow();
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, []);

  return (
    <div className="mx-auto max-w-[1500px] p-6 lg:p-8">
      <h1 className="text-title">Model Lab</h1>
      <p className="mt-2 max-w-[62ch] text-lead text-ink-2">Every model here was trained by the team, on this laptop, from random or default values. Nothing pretrained was used.</p>
      <nav aria-label="Chapters" className="sticky top-0 z-20 -mx-6 mt-4 bg-ground px-6 lg:-mx-8 lg:px-8">
        <ul className="flex gap-1 overflow-x-auto py-2" data-lenis-prevent-horizontal>
          {CHAPTERS.map(([id, name]) => (
            <li key={id}>
              <a href={`#${id}`} aria-current={here === id ? "true" : undefined}
                onClick={(e) => { e.preventDefault(); history.replaceState(null, "", `#${id}`); setHere(id); }}
                className={`flex min-h-11 items-center whitespace-nowrap rounded-control px-3 text-small transition-colors duration-hover ${here === id ? "bg-ink font-bold text-sheet" : "text-ink-2 hover:bg-chosen hover:text-ink"}`}>{name}</a>
            </li>
          ))}
        </ul>
      </nav>
      {here === "try" && <Chapter id="try" title="Scan a message" lead="Paste any message, or press a sample: each press gives another real message, some scams and some normal. Both models read it and say why."><ScanDesk samples={samples} /></Chapter>}
      {problem && <div className="mt-8"><Notice problem={problem} retry={refresh} /></div>}
      {!report && !problem && here !== "try" && <div className="mt-8"><Loading rows={8} /></div>}
      {report && <Here.Provider value={here}><Chapters report={report} start={samples[0]?.message ?? ""} /></Here.Provider>}
    </div>
  );
}

function Chapter({ id, title, lead, children }: { id: string; title: string; lead: string; children: React.ReactNode }) {
  if (useContext(Here) !== id) return null;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="appear pt-6">
      <h2 id={`${id}-title`} className="text-title">{title}</h2>
      <p className="mb-6 mt-1 max-w-[65ch] text-ink-2">{lead}</p>
      {children}
    </section>
  );
}

const Sheet = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`min-w-0 card p-6 ${className}`}>{children}</div>;

function Scores({ models, selected }: { models: Record<string, Metrics>; selected: string }) {
  const cell = (v?: number) => (v === undefined ? "–" : percent(v, 1));
  return (
    <div className="overflow-x-auto" data-lenis-prevent-horizontal tabIndex={0} role="group" aria-label="Scores of each model">
      <table className="w-full min-w-[640px] text-small">
        <thead><tr className="border-b border-line text-left [&>th]:py-2 [&>th]:pe-4"><th scope="col">Model</th><th scope="col">Recall</th><th scope="col">Precision</th><th scope="col">False alarms</th><th scope="col">Accuracy</th><th scope="col">PR-AUC</th></tr></thead>
        <tbody>
          {Object.entries(models).map(([id, m]) => (
            <tr key={id} className={`border-b border-line last:border-0 [&>*]:py-2.5 [&>*]:pe-4 ${id === selected ? "font-bold" : ""}`}>
              <th scope="row" className="text-left font-[inherit]">{MODEL_NAMES[id] ?? id}{id === selected && <span className="block text-caption font-normal text-accent">Used in the app</span>}</th>
              <td className="number">{cell(m.recall)}</td><td className="number">{m.confusion.tp + m.confusion.fp ? cell(m.precision) : "–"}</td><td className="number">{cell(m.fpr)}</td><td className="number">{cell(m.accuracy)}</td><td className="number">{m.pr_auc?.toFixed(4) ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Chapters({ report, start }: { report: Report; start: string }) {
  const { reports: r, evaluation: test, robustness } = report;
  const pick = r.selection;
  const overall = test?.composite ?? pick.validation_composite;
  const languages = test?.by_language ?? pick.validation_by_language;
  const set = test ? "test" : "validation";
  const order = ["en", "roman_ur", "ur", "ar"].filter((l) => languages[l]);
  const worst = Object.values(robustness?.tricks ?? {}).reduce((a, b) => (Math.max(b.messages_drop, b.links_drop ?? 0) > Math.max(a.messages_drop, a.links_drop ?? 0) ? b : a), { name: "", messages_drop: -1, links_drop: -1 } as { name: string; messages_drop: number; links_drop?: number });
  const goals: [string, string, string, boolean][] = [
    ["Accuracy", percent(overall.accuracy, 1), "at least 80%", overall.accuracy >= 0.8],
    ["Recall on malicious messages", percent(overall.recall, 1), "at least 75%", overall.recall >= 0.75],
    ["False alarms on safe messages", percent(overall.fpr ?? 0, 1), "at most 10%", (overall.fpr ?? 1) <= 0.1],
    ...(test ? [
      ["Calibration gap, text model", test.text.models[test.text.selected].ece.toFixed(4), "at most 0.10", test.text.models[test.text.selected].ece <= 0.1],
      ["Calibration gap, link model", test.url.models[test.url.selected].ece.toFixed(4), "at most 0.10", test.url.models[test.url.selected].ece <= 0.1]] as [string, string, string, boolean][] : []),
    ...(robustness ? [[`Largest recall loss from a trick (${worst.name})`, `${(robustness.worst_drop * 100).toFixed(1)} points`, "at most 10 points", robustness.worst_drop <= 0.1]] as [string, string, string, boolean][] : []),
  ];
  return (
    <>
      {!test && <p role="note" className="mt-8 rounded-sheet bg-suspicious-tint p-4"><strong>Development version {report.version}.</strong> The final test has not been run. Results below come from validation data, which was also used to choose the settings, so they look a little better than reality.</p>}

      <Chapter id="explore" title="How good is it?" lead="No detector is perfect. See how often this one is right, and what changes when it is stricter."><Explore report={report} /></Chapter>

      <Chapter id="data" title="What it learned from" lead="Public datasets only. Copies and near copies were kept in one split, so the test measures new messages and not memory.">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Sheet>
            <h3 className="mb-3 text-lead">Where it came from</h3>
            <ul className="flex flex-col">
              {report.datasets.filter((d) => d.id !== "real_roman_urdu" || test?.real_roman_urdu.n).map((d) => (
                <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 border-b border-line py-2.5 text-small last:border-0">
                  <span className="font-bold">{d.title.split(".")[0].replace(/, from the it4lia mirror/, "")}</span>
                  <span className="number text-right">{d.rows_out === undefined ? "" : `${count(d.rows_out)} kept`}</span>
                  <span className="text-ink-2">{d.licence}</span>
                  <span className="number text-right text-ink-2">{d.rows_in === undefined ? "" : `of ${count(d.rows_in)}`}</span>
                </li>
              ))}
            </ul>
          </Sheet>
          <div className="flex flex-col gap-6">
            <Sheet>
              <h3 className="mb-3 text-lead">Messages per language</h3>
              <table className="w-full text-small">
                <thead><tr className="text-left [&>th]:pb-2"><th scope="col">Language</th>{SPLITS.map(([k, n]) => <th key={k} scope="col" className="ps-3 text-right">{n}</th>)}</tr></thead>
                <tbody>{["en", "ur", "roman_ur", "ar"].flatMap((l) => [0, 1].map((y) => (
                  <tr key={l + y} className={y ? "border-b border-line last:border-0 [&>*]:pb-2" : "[&>*]:pt-2"}>
                    <th scope="row" className="text-left font-normal">{y ? <span className="text-ink-2">of them malicious</span> : <strong>{LANGUAGES[l]}</strong>}</th>
                    {SPLITS.map(([k]) => <td key={k} className={`number ps-3 text-right ${y ? "text-ink-2" : ""}`}>{count((r.data.text[`${l}/1`]?.[k] ?? 0) + (y ? 0 : r.data.text[`${l}/0`]?.[k] ?? 0))}</td>)}
                  </tr>
                )))}</tbody>
              </table>
            </Sheet>
            <Sheet>
              <h3 className="mb-2 text-lead">What to know about it</h3>
              <ul className="flex list-disc flex-col gap-1.5 ps-5 text-small">
                <li>Urdu and Arabic messages are machine translations. Roman Urdu is converted from that Urdu. Real messages will differ.</li>
                <li>For SMS, spam stands in for phishing. English also has real phishing mail.</li>
                <li>Every safe link in one set began with https://www and had no path. We added {count(report.datasets.find((d) => d.id === "commoncrawl")?.rows_out ?? 0)} safe links from Common Crawl, most of them with a path, so the model could not rely on that shortcut.</li>
              </ul>
            </Sheet>
          </div>
        </div>
      </Chapter>

      <Chapter id="training" title="How it works" lead="Three models work together. Two of them score, and one tells which language the message is in.">
        <div className="grid gap-6 lg:grid-cols-3">
          <Sheet><h3 className="text-lead">Text model</h3><p className="mt-2 text-small">
            {report.text_model.kind === "textcnn" ? "A small neural network that looks for telling phrases of 3 to 5 words. Every weight started as a random number." : "Turns words and pieces of words into numbers, then weighs them."}{" "}
            It knows {count(report.text_model.vocabulary)} words from the training messages. Long messages are read in overlapping parts, but padding can still hide a scam: see “Where it fails”.</p></Sheet>
          <Sheet><h3 className="text-lead">Link model</h3><p className="mt-2 text-small">{count(r.url.params.trees)} small decision trees read {r.url.features.length} facts about a link, such as its length and the site name. The link is never opened.</p></Sheet>
          <Sheet><h3 className="text-lead">Language detector</h3><p className="mt-2 text-small">Looks at groups of 1 to 4 letters. It trained on {count(r.langid.train_rows)} pieces of text. If it is not sure, the message cannot be called Safe.</p></Sheet>
        </div>
      </Chapter>

      <Chapter id="winner" title="Which model won" lead="The rule was written before any result was seen: the best validation score wins, a tie within 0.01 goes to the faster model, and the winner must beat the simple baseline.">
        <div className="grid gap-6 lg:grid-cols-2">
          <Sheet>
            <Bars caption="Text models, validation PR-AUC (higher is better)" rows={Object.entries(pick.text_candidates).sort((a, b) => b[1].val_pr_auc - a[1].val_pr_auc).map(([id, c]) => ({ name: MODEL_NAMES[id] ?? id, value: c.val_pr_auc, strong: id === pick.text_selected, note: `95% scored within ${c.p95_ms} ms` }))} />
          </Sheet>
          <Sheet>
            <Bars caption="Link models, validation PR-AUC. The grey rows below use only one fact, to check for shortcuts." rows={[
              { name: "XGBoost", value: pick.url_candidates.xgboost.val_pr_auc, strong: true },
              { name: "Logistic regression (baseline)", value: pick.url_candidates.logistic_regression.val_pr_auc },
              { name: "Only http or https", value: r.url.shortcut_check.https },
              { name: "Only the length", value: r.url.shortcut_check.length }]} />
          </Sheet>
        </div>
        {test && (
          <div className="mt-6 grid gap-6">
            <Sheet><h3 className="mb-3 text-lead">Text models on the test messages</h3><Scores models={test.text.models} selected={test.text.selected} /></Sheet>
            <Sheet><h3 className="mb-3 text-lead">Link models on the test links</h3><Scores models={test.url.models} selected={test.url.selected} /></Sheet>
          </div>
        )}
      </Chapter>

      <Chapter id="results" title="Results" lead={`The complete verdict, both models together, on ${count(overall.n)} ${set} messages. A message counts as flagged above ${pick.thresholds.malicious}.`}>
        {RELEASE_NOTES[report.version] && <p role="note" className="mb-6 rounded-sheet bg-suspicious-tint p-4">{RELEASE_NOTES[report.version]}</p>}
        <Sheet className="mb-6">
          <h3 className="mb-3 text-lead">Targets</h3>
          <table className="w-full text-small">
            <thead><tr className="border-b border-line text-left [&>th]:py-2"><th scope="col">Measure</th><th scope="col">Measured</th><th scope="col">Target</th><th scope="col">Result</th></tr></thead>
            <tbody>{goals.map(([name, value, goal, met]) => (
              <tr key={name} className="border-b border-line last:border-0 [&>*]:py-2.5"><th scope="row" className="pe-4 text-left font-normal">{name}</th><td className="number font-bold">{value}</td><td className="text-ink-2">{goal}</td><td className={`font-bold ${met ? "text-safe" : "text-malicious"}`}>{met ? "Met" : "Missed"}</td></tr>
            ))}</tbody>
          </table>
        </Sheet>
        <div className="grid gap-6 xl:grid-cols-2">
          <Sheet><h3 className="mb-1 text-lead">Malicious messages caught</h3><Intervals caption={test ? "Recall by language, with the range the true value likely falls in" : "Recall by language"} target={0.75} targetName="Target: at least 75%" rows={order.map((l) => range(LANGUAGES[l], languages[l], "recall", languages[l].positives))} /></Sheet>
          <Sheet><h3 className="mb-1 text-lead">Safe messages flagged by mistake</h3><Intervals caption="False alarms by language. The scale ends at 30%." max={0.3} target={0.1} targetName="Target: at most 10%" rows={order.map((l) => range(LANGUAGES[l], languages[l], "fpr", languages[l].n - languages[l].positives))} /></Sheet>
          <Sheet><Matrix title="All messages" m={overall.confusion} /></Sheet>
          {test && <Sheet><Matrix title="All links" m={test.url.models[test.url.selected].confusion} /></Sheet>}
          {test && <Sheet><Reliability title="Is the text score honest?" bins={test.text.calibration} ece={test.text.models[test.text.selected].ece} /></Sheet>}
          {test && <Sheet><Reliability title="Is the link score honest?" bins={test.url.calibration} ece={test.url.models[test.url.selected].ece} /></Sheet>}
        </div>
        {test && (
          <Sheet className="mt-6">
            <h3 className="mb-2 text-lead">Harder tests</h3>
            <ul className="flex list-disc flex-col gap-2 ps-5">
              <li>Newest phishing links from OpenPhish: caught <strong className="number">{percent(test.newest_links.all.recall, 1)}</strong> of {test.newest_links.all.n}. On sites never seen in training: <strong className="number">{percent(test.newest_links.domains_never_seen.recall, 1)}</strong> of {test.newest_links.domains_never_seen.n}. A trial run had already scored 43 of them with an earlier version. Nothing was changed because of it.</li>
              <li>Language detector: right on <strong className="number">{percent(test.language_detector.accuracy_full_text, 1)}</strong> of full texts and <strong className="number">{percent(test.language_detector.accuracy_3_to_12_words, 1)}</strong> of pieces with 3 to 12 words.</li>
              <li>Real Roman Urdu messages collected by the team: {test.real_roman_urdu.n ? <>caught <strong className="number">{percent(test.real_roman_urdu.recall ?? 0, 1)}</strong> of the scams among {test.real_roman_urdu.n} messages.</> : "none were available for this version, so this is not measured."}</li>
            </ul>
          </Sheet>
        )}
      </Chapter>

      <Chapter id="fails" title="Where it fails" lead="No detector catches everything. These are the known weak points of this one.">
        <div className="grid gap-6 xl:grid-cols-2">
          {test && ([["Missed", test.errors.false_negatives, "malicious messages were not flagged"], ["False alarms", test.errors.false_positives, "safe messages were flagged"]] as const).map(([title, e, words]) => (
            <Sheet key={title}>
              <h3 className="text-lead">{title}</h3>
              <p className="mb-4 mt-1 text-small"><strong className="number">{count(e.count)}</strong> {words}.</p>
              <Bars caption="By length of the message" max={Math.max(1, ...Object.values(e.by_length))} rows={["1-5 words", "6-20", "21-100", "over 100"].map((k) => ({ name: k === "6-20" || k === "21-100" ? `${k} words` : k === "over 100" ? "Over 100 words" : k, value: e.by_length[k] ?? 0, label: count(e.by_length[k] ?? 0) }))} />
              <h4 className="mb-2 mt-4 font-text text-small font-bold">Examples, with numbers and links masked</h4>
              <ul className="flex flex-col gap-2 text-small">{e.examples.slice(0, 4).map((x, i) => <li key={i} className="rounded-sheet bg-ground px-3 py-2"><span {...script(x.language)} className="script">{x.text}</span></li>)}</ul>
            </Sheet>
          ))}
          {robustness && (
            <Sheet className="xl:col-span-2">
              <h3 className="text-lead">Recall after each trick</h3>
              <Bars caption={`Share of malicious messages still caught. Without a trick: ${percent(robustness.original.messages.malicious, 1)}. Link tricks use only the ${robustness.messages_with_links} messages that have a link, where it is ${percent(robustness.original.messages_with_links.malicious, 1)} without a trick.`}
                rows={Object.values(robustness.tricks).map((t) => ({ name: t.name, value: t.messages.malicious, label: percent(t.messages.malicious, 1), note: Math.abs(t.messages_drop) < 0.0005 ? "No change" : `${t.messages_drop > 0 ? "Drop" : "Rise"} of ${Math.abs(t.messages_drop * 100).toFixed(1)} points` }))} />
              <div className="mt-6"><Bars caption={`Share of ${count(robustness.links)} phishing links still caught by the link model alone. Without a trick: ${percent(robustness.original.links, 1)}.`}
                rows={Object.values(robustness.tricks).filter((t) => t.links !== undefined).map((t) => ({ name: t.name, value: t.links!, label: percent(t.links!, 1) }))} /></div>
            </Sheet>
          )}
          <Sheet className="xl:col-span-2">
            <h3 className="mb-2 text-lead">Limits</h3>
            <ul className="flex max-w-[75ch] list-disc flex-col gap-1.5 ps-5 text-small">
              <li>Scams in everyday Roman Urdu can be missed. The training text was converted from translated Urdu, not collected from people.</li>
              <li>One word or a bare number is too little to judge. The score can be high or low, and it is marked low confidence.</li>
              <li>The normal English mail is from 2008 or earlier, so newer styles of mail may be misjudged.</li>
              <li>A phishing page on a well-known website looks safe, because only its address is read.</li>
              <li>A shortened link hides its target, and we never open links to find out.</li>
              <li>A link written inside a message without http or www, such as “site.com/login”, is read as words only. Put it in the links box to have it checked.</li>
              <li>The models do not see attachments, pictures or the sender.</li>
            </ul>
          </Sheet>
        </div>
      </Chapter>

      {useContext(Here) === "evasion" && <div className="appear pt-6"><EvasionLab start={start} /></div>}
    </>
  );
}
