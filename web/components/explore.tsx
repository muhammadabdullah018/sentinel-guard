"use client";
import { useMemo, useState } from "react";
import limits from "@/lib/limits.json";
import { LANGUAGES, percent } from "@/lib/format";
import type { Report } from "@/lib/lab";

/** A hundred messages as squares. People understand "92 of 100" sooner than a percentage. */
function Hundred({ on, colour, words }: { on: number; colour: string; words: string }) {
  return (
    <div role="img" aria-label={words} className="grid max-w-[240px] grid-cols-10 gap-1.5">
      {Array.from({ length: 100 }, (_, i) => <span key={i} className={`aspect-square rounded-[3px] transition-colors duration-panel ${i < on ? colour : "bg-line"}`} style={{ transitionDelay: `${i * 3}ms` }} />)}
    </div>
  );
}

function Pair({ recall, fpr }: { recall: number; fpr: number }) {
  const caught = Math.round(recall * 100);
  const wrong = Math.round(fpr * 100);
  return (
    <div className="grid gap-8 sm:grid-cols-2 xl:gap-6">
      <div>
        <p className="mb-3"><strong className="number text-hero text-accent">{caught}</strong> <span className="block text-small sm:min-h-[2.7rem]">of 100 scams are caught</span></p>
        <Hundred on={caught} colour="bg-accent" words={`${caught} of 100 scams are caught`} />
        <p className="number mt-3 text-small text-ink-2">Exactly {percent(recall, 2)}. The grey ones get through.</p>
      </div>
      <div>
        <p className="mb-3"><strong className="number text-hero">{wrong}</strong> <span className="block text-small sm:min-h-[2.7rem]">of 100 safe messages are flagged by mistake</span></p>
        <Hundred on={wrong} colour="bg-ink" words={`${wrong} of 100 safe messages are flagged by mistake`} />
        <p className="number mt-3 text-small text-ink-2">Exactly {percent(fpr, 2)}. The grey ones pass, as they should.</p>
      </div>
    </div>
  );
}

export function Explore({ report }: { report: Report }) {
  const test = report.evaluation;
  const [language, setLanguage] = useState("all");
  const released = report.reports.selection.thresholds.malicious;
  const [line, setLine] = useState(released);
  const at = useMemo(() => limits.lines.reduce((best, l) => (Math.abs(l[0] - line) < Math.abs(best[0] - line) ? l : best)), [line]);
  const m = test && (language === "all" ? test.composite : test.by_language[language]);
  const low = limits.lines[0][0];
  const high = limits.lines.at(-1)![0];
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {test && m && (
        <section aria-labelledby="hundred" className="card p-6 lg:p-8">
          <h3 id="hundred" className="text-heading">What happens to 100 messages?</h3>
          <p className="mb-5 mt-1 text-small text-ink-2">From the final test. Pick a language and compare.</p>
          <div role="group" aria-label="Language" className="mb-7 flex flex-wrap gap-2">
            {["all", "en", "ur", "roman_ur", "ar"].map((l) => (
              <button key={l} type="button" aria-pressed={language === l} onClick={() => setLanguage(l)} className={`button ${language === l ? "bg-ink text-sheet" : "button-quiet"}`}>{l === "all" ? "All languages" : LANGUAGES[l]}</button>
            ))}
          </div>
          <Pair recall={m.recall} fpr={m.fpr ?? 0} />
          <p className="mt-6 text-small text-ink-2">Measured on {m.positives.toLocaleString("en")} scams and {(m.n - m.positives).toLocaleString("en")} safe messages.{m.positives < 100 && " That is few, so the true value can be several points higher or lower."}</p>
        </section>
      )}
      <section aria-labelledby="line" className="card p-6 lg:p-8">
        <h3 id="line" className="text-heading">Move the line</h3>
        <p className="mb-5 mt-1 text-small text-ink-2">Every message gets a score from 0 to 1. Above the line it is called Malicious. Slide it and see what you win and lose.</p>
        <div className="mb-7">
          <div className="flex items-baseline justify-between gap-4"><label htmlFor="limit" className="font-bold">Malicious above</label><output htmlFor="limit" className="number text-title font-bold">{at[0].toFixed(3)}</output></div>
          <input id="limit" type="range" min={low} max={high} step={0.005} value={line} onChange={(e) => setLine(Number(e.target.value))} aria-describedby="limit-help" className="slider mt-1 h-11 w-full" style={{ "--fill": `${((line - low) / (high - low)) * 100}%` } as React.CSSProperties} />
          <div id="limit-help" className="flex justify-between gap-4 text-caption text-ink-2"><span>Catches more, more mistakes</span><span>Fewer mistakes, misses more</span></div>
        </div>
        <Pair recall={at[1]} fpr={at[2]} />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[46ch] text-small text-ink-2">From validation data, which was used to choose the line. The final test gave slightly different numbers.</p>
          <button type="button" className="button button-quiet" disabled={Math.abs(line - released) < 0.0001} onClick={() => setLine(released)}>Back to our line, {released}</button>
        </div>
      </section>
    </div>
  );
}
