"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { dayOf } from "@/lib/format";
import type { Settings, Usage } from "@/lib/types";
import { Loading, Notice, PageHead } from "./parts";

const two = (n: number) => n.toFixed(2);

export function ConfigDesk() {
  const [saved, setSaved] = useState<(Settings & { defaults: Settings | null }) | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");

  const pick = (s: Settings): Settings => ({ malicious_threshold: s.malicious_threshold, suspicious_threshold: s.suspicious_threshold, w_nlp: s.w_nlp, w_url: s.w_url });
  const refresh = useCallback(async () => {
    try {
      const [s, u] = await Promise.all([load<Settings & { defaults: Settings | null }>("settings"), load<Usage>("usage")]);
      setSaved(s);
      setDraft(pick(s));
      setUsage(u);
      setProblem(null);
    } catch (error) {
      setProblem(problemOf(error));
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  async function save() {
    if (!draft || !saved) return;
    setState("saving");
    try {
      const now = await load<Settings>("settings", { method: "PUT", body: draft });
      setSaved({ ...now, defaults: saved.defaults });
      setDraft(now);
      setProblem(null);
      setState("saved");
    } catch (error) {
      setProblem(problemOf(error));
      setState("idle");
    }
  }

  const change = (part: Partial<Settings>) => { setDraft((d) => d && { ...d, ...part }); setState("idle"); };
  const dirty = draft && saved && JSON.stringify(draft) !== JSON.stringify(pick(saved));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  const defaults = saved?.defaults ? pick(saved.defaults) : null;
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-12 p-6 lg:p-8">
      <PageHead title="System Config">Where the lines are drawn between Safe, Suspicious and Malicious.</PageHead>
      {problem && <Notice problem={problem} retry={draft ? undefined : refresh} />}
      {/* As tall as the settings, so the panels below do not drop when they arrive. */}
      {!draft && !problem && <div className="min-h-[629px]"><Loading rows={10} /></div>}
      {draft && (
        <section aria-labelledby="rules" className="card p-6 lg:p-8">
          <h2 id="rules" className="text-heading">When to raise the alarm</h2>
          <div className="mt-6 flex flex-col gap-8">
            <Slider label="Call it Malicious above" value={draft.malicious_threshold} min={0} max={1}
              onChange={(v) => { const m = Math.max(v, 0.01); change({ malicious_threshold: m, suspicious_threshold: Math.min(draft.suspicious_threshold, Number((m - 0.01).toFixed(4))) }); }}
              help="Lower catches more phishing and also stops more normal messages. Higher does the opposite." />
            <Slider label="Call it Suspicious from" value={draft.suspicious_threshold} min={0} max={1}
              onChange={(v) => change({ suspicious_threshold: Math.min(v, Number((draft.malicious_threshold - 0.01).toFixed(4))) })} help="Anything between this and the Malicious line is worth a second look. Below it, the message is Safe." />
            <Slider label="Weight of the wording" value={draft.w_nlp} min={0} max={1} onChange={(v) => change({ w_nlp: v, w_url: Number((1 - v).toFixed(4)) })}
              help={`When a message has a link, the wording counts ${two(draft.w_nlp)} and the link counts ${two(draft.w_url)}. Without a link, only the wording counts.`} />
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button className="button button-primary" onClick={save} disabled={!dirty || state === "saving"}>{state === "saving" ? "Saving…" : "Save changes"}</button>
            {defaults && <button className="button button-quiet" onClick={() => change(defaults)} disabled={JSON.stringify(draft) === JSON.stringify(defaults)}>Use the measured defaults</button>}
            <p role="status" className="text-small text-ink-2">{state === "saved" ? "Saved. The next scan uses these values." : dirty ? "Not saved yet." : ""}</p>
          </div>
        </section>
      )}
      <KeyCard />
      {usage && <UsageCard usage={usage} />}
    </div>
  );
}

function Slider({ label, value, min, max, onChange, help }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; help: string }) {
  const id = label.replaceAll(" ", "-");
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-lead">{label}</label>
        <output htmlFor={id} className="number text-heading font-bold">{Number(value.toFixed(2)) === value ? two(value) : value.toFixed(4)}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={0.01} value={value} aria-describedby={`${id}-help`}
        onChange={(e) => onChange(Number(e.target.value))} className="slider mt-2 h-11 w-full" style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
      <p id={`${id}-help`} className="text-small text-ink-2">{help}</p>
    </div>
  );
}

function KeyCard() {
  const [key, setKey] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    setNote("");
    try { await work(); } catch (error) { setProblem(problemOf(error)); } finally { setBusy(false); }
  }
  const reveal = () => run(async () => {
    const answer = await load<{ key: string; created_at: string | null }>("keys/active");
    setKey(answer.key);
    setCreated(answer.created_at);
  });
  const replace = () => run(async () => {
    dialog.current?.close();
    setKey((await load<{ key: string }>("keys/regenerate", { method: "POST" })).key);
    setCreated(new Date().toISOString());
    setNote("New key is ready. The old one stopped working.");
  });
  const copy = async () => {
    try { await navigator.clipboard.writeText(key ?? ""); setNote("Copied."); } catch { setNote("Copying was blocked. Select the key and copy it."); }
  };

  return (
    <section aria-labelledby="key" className="card p-6 lg:p-8">
      <h2 id="key" className="text-heading">API key</h2>
      <p className="mt-2 max-w-[62ch] text-ink-2">Other programs, such as the Chrome extension, send this key with every scan. Anyone who has it can scan as you, so keep it private.</p>
      <p className="number my-5 min-h-12 break-all rounded-control bg-ground px-4 py-3 text-small">{key ?? "sg_••••••••••••••••••••••••••••"}</p>
      {created && key && <p className="-mt-3 mb-4 text-small text-ink-2">Created {dayOf(created)}</p>}
      {problem && <div className="mb-4"><Notice problem={problem} /></div>}
      <div className="flex flex-wrap items-center gap-3">
        {key ? <><button className="button button-primary" onClick={copy}>Copy key</button><button className="button button-quiet" onClick={() => { setKey(null); setNote(""); }}>Hide key</button></>
          : <button className="button button-primary" onClick={reveal} disabled={busy}>Show key</button>}
        <button className="button button-quiet" onClick={() => dialog.current?.showModal()} disabled={busy}>Replace key</button>
        <p role="status" className="text-small text-ink-2">{note}</p>
      </div>
      <dialog ref={dialog} aria-labelledby="replace" data-lenis-prevent className="m-auto max-w-[460px] rounded-sheet bg-sheet p-8 text-ink shadow-lift">
        <h3 id="replace" className="text-heading">Replace the API key?</h3>
        <p className="my-4">The old key stops working at once. Every program that uses it needs the new one.</p>
        <div className="flex flex-wrap gap-3">
          <button className="button button-danger" onClick={replace}>Replace key</button>
          <button className="button button-quiet" onClick={() => dialog.current?.close()} autoFocus>Keep the old key</button>
        </div>
      </dialog>
    </section>
  );
}

function UsageCard({ usage }: { usage: Usage }) {
  const most = Math.max(1, ...usage.daily.map((d) => d.calls));
  return (
    <section aria-labelledby="usage" className="card p-6 lg:p-8">
      <h2 id="usage" className="text-heading">Usage</h2>
      <p className="mt-2"><span className="number text-title font-bold">{usage.calls_this_month.toLocaleString("en")}</span> scans this month</p>
      <div className="mt-6 flex h-28 items-end gap-1.5" role="img" aria-label={`Scans per day for the last 14 days: ${usage.daily.map((d) => `${dayOf(d.day)} ${d.calls}`).join(", ")}`}>
        {usage.daily.map((d) => (
          <div key={d.day} className="group relative flex h-full flex-1 items-end" title={`${dayOf(d.day)}: ${d.calls}`}>
            <div className={`w-full rounded-t-[3px] transition-colors duration-hover ${d.calls ? "bg-ink group-hover:bg-accent" : "bg-line"}`} style={{ height: d.calls ? `${Math.max(4, (d.calls / most) * 100)}%` : "2px" }} />
          </div>
        ))}
      </div>
      <p className="mt-2 flex justify-between text-caption text-ink-2"><span>{dayOf(usage.daily[0].day)}</span><span>Today, busiest day {most}</span></p>
    </section>
  );
}
