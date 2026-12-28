"use client";
import { useLenis } from "lenis/react";
import { useEffect, useRef, useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { LANGUAGES, LINK_REASONS, percent, score, script, scriptOf, tone } from "@/lib/format";
import { readable } from "@/lib/marks";
import type { ScanResult } from "@/lib/types";
import { Exhibit, Links, LowConfidence, Notice, ScoreBar } from "./parts";

export type Sample = { language: string; name: string; message: string };
type Done = { result: ScanResult; message: string; urls: string[] };

const MAX = 50_000;

export function ScanDesk({ samples }: { samples: Sample[] }) {
  const [message, setMessage] = useState("");
  const [links, setLinks] = useState("");
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [lit, setLit] = useState<number | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const verdict = useRef<HTMLDivElement>(null);

  function reset() {
    setDone(null);
    setProblem(null);
    setMessage("");
    setLinks("");
    requestAnimationFrame(() => field.current?.focus());
  }

  async function scan(event: React.FormEvent) {
    event.preventDefault();
    if (!message.trim()) {
      setEmpty(true);
      field.current?.focus();
      return;
    }
    const urls = links.split("\n").map((l) => l.trim()).filter(Boolean);
    setBusy(true);
    setProblem(null);
    try {
      const result = await load<ScanResult>("scan", { method: "POST", body: { message, urls } });
      setDone({ result, message, urls });
      if (result.verdict !== "Malicious") requestAnimationFrame(() => verdict.current?.focus());
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setBusy(false);
    }
  }

  const draft = scriptOf(message);
  return (
    <div className="mx-auto grid max-w-[1500px] items-start gap-8 p-6 lg:p-8 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)] xl:gap-12">
      <section aria-labelledby="title" className="min-w-0">
        <h1 id="title" className="mb-6 text-title">Threat Scan</h1>
        {problem && <div className="mb-4"><Notice problem={problem} /></div>}
        <form onSubmit={scan} noValidate className="relative overflow-hidden rounded-sheet bg-sheet shadow-contact" aria-busy={busy}>
          {done ? (
            <div className="p-6 lg:p-8">
              <h2 className="mb-3 text-small font-bold" style={{ fontStretch: "100%", letterSpacing: 0 }}>Message</h2>
              <Exhibit message={done.message} reasons={done.result.indicators.text} language={done.result.language} lit={lit} onLight={setLit}
                className="max-h-[55vh] min-h-[220px] max-w-[70ch] overflow-y-auto text-body" />
              <div className="mt-6"><Links text={done.message} submitted={done.urls} /></div>
            </div>
          ) : (
            <div className="flex flex-col gap-6 p-6 lg:p-8">
              <label className="flex flex-col gap-2 text-small font-bold">Message
                <textarea ref={field} value={message} maxLength={MAX} rows={8} data-lenis-prevent {...draft} disabled={busy} autoFocus
                  aria-invalid={empty} aria-describedby={empty ? "empty" : undefined} placeholder="Paste a message in English, Urdu, Roman Urdu or Arabic"
                  onChange={(e) => { setMessage(e.target.value); setEmpty(false); }}
                  className="script field resize-y py-3 text-body font-normal" />
              </label>
              {empty && <p id="empty" role="alert" className="-mt-4 text-small text-malicious">Paste a message first.</p>}
              <label className="flex flex-col gap-2 text-small font-bold">Links, one per line
                <textarea value={links} rows={2} data-lenis-prevent dir="ltr" disabled={busy} spellCheck={false} onChange={(e) => setLinks(e.target.value)}
                  placeholder="Optional. Links inside the message are found on their own." className="field resize-y py-3 font-normal" />
              </label>
            </div>
          )}
          {busy && <div aria-hidden="true" className="sweep pointer-events-none absolute inset-x-0 top-6 h-[3px] bg-accent" style={{ "--sweep": "380px" } as React.CSSProperties} />}
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-6 py-4 lg:px-8">
            {done ? (
              <button type="button" className="button button-primary" onClick={reset}>Scan another message</button>
            ) : (
              <button className="button button-primary" disabled={busy}>
                {busy ? "Scanning…" : "Initiate Scan"}
                <span aria-hidden="true" className="arrow">→</span>
              </button>
            )}
            {!done && samples.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 sm:ms-auto" role="group" aria-label="Fill in a sample">
                <span className="text-small text-ink-2">Try a sample:</span>
                {samples.map((s) => (
                  <button key={s.language} type="button" className="button button-quiet" disabled={busy}
                    onClick={() => { setMessage(s.message); setLinks(""); setEmpty(false); setProblem(null); }}>{s.name}</button>
                ))}
              </div>
            )}
          </div>
        </form>
      </section>

      <section aria-label="Result" ref={verdict} tabIndex={-1} className="min-w-0 outline-none xl:sticky xl:top-8 xl:pt-[72px]" aria-live="polite">
        {done ? <Findings done={done} lit={lit} onLight={setLit} /> : (
          <div className="max-w-[46ch] text-ink-2">
            <h2 className="mb-2 text-heading text-ink">{busy ? "Examining the message" : "Nothing on the desk yet"}</h2>
            <p>{busy ? "Two models read it at the same time: one for the wording, one for the links." : "The verdict, both scores and the reasons appear here. Links are never opened."}</p>
          </div>
        )}
      </section>
      {done?.result.verdict === "Malicious" && <Overlay done={done} onDismiss={reset} />}
    </div>
  );
}

function Findings({ done: { result, message }, lit, onLight }: { done: Done; lit?: number | null; onLight?: (r: number | null) => void }) {
  const colour = tone[result.verdict];
  return (
    <div className="flex flex-col gap-6">
      <div className={`rounded-sheet px-5 py-6 ${colour.tint} ${colour.text}`}>
        <p className="stamp text-hero 2xl:text-stamp" role="status">{result.verdict}</p>
        <p className="mt-4 text-body text-ink">Composite score <span className="number font-bold">{score(result.composite_score)}</span></p>
        {result.low_confidence && <p className="mt-1 text-small text-ink"><strong>Low confidence.</strong> The models know too little of this text, so it cannot be called Safe.</p>}
        {result.urls_truncated && <p className="mt-1 text-small text-ink">Only the first 20 links were checked, so it cannot be called Safe.</p>}
      </div>
      <ScoreBar title="NLP Threat Score" value={result.nlp_score} />
      <ScoreBar title="URL Risk Score" value={result.url_score} />
      <Reasons result={result} message={message} lit={lit} onLight={onLight} />
      <p className="text-small text-ink-2">
        Language: <strong className="text-ink">{LANGUAGES[result.language] ?? result.language}</strong>{" "}
        ({percent(result.language_confidence)} sure). Took {result.processing_time_ms} ms.
      </p>
    </div>
  );
}

function Reasons({ result, message, lit, onLight }: { result: ScanResult; message: string; lit?: number | null; onLight?: (r: number | null) => void }) {
  const { text, url } = result.indicators;
  const words = readable(message, text);
  return (
    <div className="flex flex-col gap-4 text-small">
      <div>
        <h3 className="mb-1.5 text-body">What pushed the wording score up</h3>
        {text.length ? (
          <ul className="flex flex-col">
            {text.map((r, i) => (
              <li key={r} onMouseEnter={() => onLight?.(i)} onMouseLeave={() => onLight?.(null)} onFocus={() => onLight?.(i)} onBlur={() => onLight?.(null)}
                tabIndex={onLight ? 0 : undefined} className={`rounded-sheet px-2 py-1 transition-colors duration-hover ${lit === i ? "bg-line" : ""}`}>
                <bdi lang={script(result.language).lang} className="script-line inline-block max-w-full font-bold">{words[i]}</bdi>
              </li>
            ))}
          </ul>
        ) : <p className="text-ink-2">No words stood out.</p>}
      </div>
      {result.url_score !== null && (
        <div>
          <h3 className="mb-1.5 text-body">What pushed the link score up</h3>
          {url.length ? <ul className="list-disc ps-5">{url.map((r) => <li key={r}>{LINK_REASONS[r] ?? r}</li>)}</ul> : <p className="text-ink-2">Nothing stood out in the links.</p>}
        </div>
      )}
      <p className="text-ink-2">Reasons show what the models used. They do not prove intent.</p>
    </div>
  );
}

/** Covers everything until the operator closes it (BR-13). A native dialog keeps focus inside. */
function Overlay({ done, onDismiss }: { done: Done; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const lenis = useLenis();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    button.current?.focus();
    lenis?.stop();
    document.documentElement.style.overflow = "hidden";
    return () => { lenis?.start(); document.documentElement.style.overflow = ""; };
  }, [lenis]);
  const { result } = done;
  return (
    <dialog ref={dialog} role="alertdialog" aria-labelledby="alarm" data-world="night" data-lenis-prevent onCancel={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === "Escape") e.preventDefault(); }}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-ground text-ink">
      <div className="appear mx-auto grid min-h-dvh max-w-[1200px] content-center gap-8 p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16 lg:p-12">
        <div>
          <h2 id="alarm" className="text-malicious"><span className="stamp text-hero sm:text-stamp">Malicious</span></h2>
          <p className="mt-4"><LowConfidence on={result.low_confidence} /></p>
          <p className="mt-4 max-w-[44ch] text-lead">Do not open its links, reply, or share any code or password.</p>
          <div className="mt-8 max-h-[34vh] overflow-y-auto rounded-sheet bg-sheet p-5" data-lenis-prevent tabIndex={0} aria-label="Message">
            <Exhibit message={done.message} reasons={result.indicators.text} language={result.language} className="text-body" />
          </div>
          <button ref={button} className="button button-primary mt-8 min-h-12 px-6 text-body" onClick={onDismiss}>Close and scan another</button>
        </div>
        <div className="flex flex-col gap-6 self-center">
          <p className="text-body">Composite score <span className="number text-heading font-bold">{score(result.composite_score)}</span></p>
          <ScoreBar title="NLP Threat Score" value={result.nlp_score} />
          <ScoreBar title="URL Risk Score" value={result.url_score} />
          <Reasons result={result} message={done.message} />
          <p className="text-small text-ink-2">Event <span className="number break-all">{result.event_id}</span></p>
        </div>
      </div>
    </dialog>
  );
}
