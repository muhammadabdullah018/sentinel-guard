"use client";
import { useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { score, scriptOf } from "@/lib/format";
import type { Evade, Side } from "@/lib/lab";
import { defang, glow } from "@/lib/marks";
import { Notice, VerdictWord } from "./parts";

const TRICKS: { group: string; items: [string, string][] }[] = [
  { group: "Hide the words", items: [["look_alike", "Look-alike letters"], ["zero_width", "Invisible characters"], ["number_letters", "Numbers as letters"], ["padding", "Harmless padding"]] },
  { group: "Hide the link", items: [["look_alike_host", "Look-alike site name"], ["at_sign", "@ before the real site"], ["ip_host", "Number instead of a name"], ["subdomains", "Extra subdomains"], ["shortener", "Link shortener"], ["percent_encoding", "Percent codes"]] },
];
const SHOWN = 1200;

export function EvasionLab({ start }: { start: string }) {
  const [message, setMessage] = useState(start);
  const [trick, setTrick] = useState("zero_width");
  const [result, setResult] = useState<Evade | null>(null);
  const [lamp, setLamp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [origin, setOrigin] = useState({ left: 80, top: 80, reach: 60 });

  const change = () => { setResult(null); setLamp(false); };

  async function run() {
    setBusy(true);
    setProblem(null);
    setLamp(false);
    try {
      setResult(await load<Evade>("lab/evade", { method: "POST", body: { message, trick } }));
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget.getBoundingClientRect();
    const box = event.currentTarget.closest("section")!.getBoundingClientRect();
    const left = button.left + button.width / 2 - box.left;
    const top = button.top + button.height / 2 - box.top;
    const far = Math.hypot(Math.max(left, box.width - left), Math.max(top, box.height - top));
    setOrigin({ left: left - 20, top: top - 20, reach: Math.ceil(far / 20) + 1 });
    setLamp((on) => !on);
  }

  const drop = result ? result.before.composite_score - result.after.composite_score : 0;
  return (
    <section id="evasion" aria-labelledby="evasion-title" data-lamp={lamp ? "on" : "off"} className="relative scroll-mt-20 overflow-hidden rounded-sheet bg-sheet shadow-contact">
      <span aria-hidden="true" className="lamp-night" style={{ left: origin.left, top: origin.top, "--reach": origin.reach } as React.CSSProperties} />
      <div data-world={lamp ? "night" : "lit"} className="lamp-content relative p-6 text-ink lg:p-10">
        <h2 id="evasion-title" className="text-title">Evasion Lab</h2>
        <p className="mt-2 max-w-[62ch] text-ink-2">Attackers change a message so a model misses it. Pick a trick, score the message before and after, then switch on the lamp to see what was hidden.</p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <label className="flex flex-col gap-2 text-small font-bold">Message
            <textarea value={message} rows={7} maxLength={30_000} data-lenis-prevent {...scriptOf(message)} onChange={(e) => { setMessage(e.target.value); change(); }} className="script field resize-y py-3 text-body font-normal" />
          </label>
          <div className="flex flex-col gap-5">
            {TRICKS.map((g) => (
              <fieldset key={g.group} disabled={busy}>
                <legend className="mb-2 text-small font-bold">{g.group}</legend>
                <div className="flex flex-wrap gap-2">
                  {g.items.map(([id, name]) => (
                    <label key={id} className={`button cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${trick === id ? "button-primary" : "button-quiet"}`}>
                      <input type="radio" name="trick" value={id} checked={trick === id} onChange={() => { setTrick(id); change(); }} className="sr-only" />{name}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button className="button button-primary min-h-12 px-5" onClick={run} disabled={busy || !message.trim()}>{busy ? "Scoring…" : "Try the trick"}</button>
          <button className="button button-quiet min-h-12 px-5" onClick={toggle} disabled={!result} aria-pressed={lamp}>{lamp ? "Lamp off" : "Switch on the lamp"}</button>
          <p role="status" className="text-small">
            {result && (drop > 0.0001 ? `The score fell by ${score(drop)}.` : drop < -0.0001 ? `The score rose by ${score(-drop)}. The trick made it look worse.` : "The score did not change. The trick had no effect.")}
            {result && result.before.text === result.after.text && " This message has nothing for this trick to change."}
          </p>
        </div>
        {problem && <div className="mt-4"><Notice problem={problem} /></div>}
        {result && (
          <div className="appear mt-8 grid gap-8 lg:grid-cols-2">
            <Panel title="Before" side={result.before} lamp={false} />
            <Panel title="After" side={result.after} lamp={lamp} original={result.before.text} />
          </div>
        )}
      </div>
    </section>
  );
}

const shown = (text: string) => defang(text.slice(0, SHOWN * 2)).slice(0, SHOWN);

function Panel({ title, side, lamp, original }: { title: string; side: Side; lamp: boolean; original?: string }) {
  const text = shown(side.text);
  const parts = lamp ? glow(text, original === undefined ? undefined : shown(original)) : null;
  const found = parts?.filter((p) => p.kind).length ?? 0;
  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h3 className="text-heading">{title}</h3>
        <span className="flex items-center gap-3"><VerdictWord verdict={side.verdict} /><span className="number text-lead font-bold">{score(side.composite_score)}</span></span>
      </div>
      <div {...scriptOf(side.text)} className="script max-h-[340px] overflow-y-auto rounded-sheet border border-line p-4 text-body" data-lenis-prevent tabIndex={0} aria-label={`${title}: message`}>
        {parts ? parts.map((p, i) => p.kind === "hidden" ? <span key={i} className="uv-hidden" /> : p.kind ? <span key={i} className="uv">{p.text}</span> : <span key={i}>{p.text}</span>) : text}
        {side.text.length > SHOWN && " …"}
      </div>
      <p className="mt-2 text-small text-ink-2">
        Text {score(side.nlp_score)}, link {side.url_score === null ? "none" : score(side.url_score)}{side.low_confidence && ", low confidence"}
      </p>
      {lamp && <p className="mt-1 text-small font-bold text-accent">{found ? `${found} changed or hidden ${found === 1 ? "place glows" : "places glow"}.` : "Nothing hidden here. This trick is in plain sight."}</p>}
    </div>
  );
}
