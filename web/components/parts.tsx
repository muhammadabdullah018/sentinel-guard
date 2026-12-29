"use client";
import { useEffect, useRef, useState } from "react";
import type { Problem } from "@/lib/client";
import { script, score, tone } from "@/lib/format";
import { defangLine, lines, linksIn, split, type Danger, type Piece } from "@/lib/marks";
import type { Verdict } from "@/lib/types";

export function PageHead({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <div>
      <h1 id={id} className="text-title">{title}</h1>
      <p className="mt-1.5 max-w-[62ch] text-ink-2">{children}</p>
    </div>
  );
}

export function Notice({ problem, retry }: { problem: Problem; retry?: () => void }) {
  return (
    <div role="alert" className="appear flex flex-wrap items-center justify-between gap-4 rounded-sheet bg-suspicious-tint p-4 text-ink">
      <div>
        <p className="font-bold">{problem.title}</p>
        <p className="text-small">{problem.message}</p>
      </div>
      {retry && <button className="button button-quiet" onClick={retry}>Try again</button>}
    </div>
  );
}

export function VerdictWord({ verdict, className = "" }: { verdict: Verdict; className?: string }) {
  return <span className={`inline-block rounded-sheet px-2 py-0.5 text-small font-bold ${tone[verdict].text} ${tone[verdict].tint} ${className}`}>{verdict}</span>;
}

/** Shown wherever a verdict is shown (SRS UI-7). */
export function LowConfidence({ on }: { on: boolean }) {
  return on ? <span className="whitespace-nowrap text-caption text-ink-2">Low confidence</span> : null;
}

const BAR: Record<string, string> = {
  "NLP Threat Score": "The text model's estimate that the wording is phishing",
  "URL Risk Score": "The link model's estimate for the riskiest link",
};

/** A model is never completely sure, so the ends are not rounded to 0 or 100. */
const chance = (value: number) => (value >= 0.995 ? "more than 99 in 100" : value < 0.005 ? "less than 1 in 100" : `${Math.round(value * 100)} in 100`);

export function ScoreBar({ title, value }: { title: "NLP Threat Score" | "URL Risk Score"; value: number | null }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-small font-bold">{title}</span>
        <span className="number text-body">{value === null ? "No URL" : score(value)}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line" role="meter" aria-label={title} aria-valuemin={0} aria-valuemax={1}
        aria-valuenow={value ?? 0} aria-valuetext={value === null ? "No URL" : score(value)}>
        {value !== null && <div key={value} className="bar h-full bg-accent" style={{ width: `${value * 100}%` }} />}
      </div>
      <p className="mt-1 text-caption text-ink-2">{value === null ? "No link was checked." : `${BAR[title]}: ${chance(value)}.`}</p>
    </div>
  );
}

/** The message as evidence. React escapes every piece, so submitted markup stays text (FR-47). Lines that raised the score are underlined. */
export function Exhibit({ message, reasons, language, danger, lit, onLight, className = "" }: {
  message: string; reasons: string[]; language: string; danger: Danger; lit?: number | null; onLight?: (reason: number | null) => void; className?: string;
}) {
  const { lang, dir } = script(language);
  let count = 0;
  const piece = (p: Piece, i: number) =>
        p.reason === undefined ? (
          p.link ? <bdi key={i} dir="ltr" className="number text-small">{p.text}</bdi> : <span key={i}>{p.text}</span>
        ) : (
          <span key={i} className={`mark ${p.link ? "number text-small" : ""}`} style={{ "--i": count++ } as React.CSSProperties} data-lit={lit === p.reason}
            tabIndex={onLight ? 0 : undefined} title={`Reason ${p.reason + 1}`}
            onMouseEnter={() => onLight?.(p.reason!)} onMouseLeave={() => onLight?.(null)} onFocus={() => onLight?.(p.reason!)} onBlur={() => onLight?.(null)}>
            {p.text}
          </span>
        );
  const all = lines(split(message, danger.words ? reasons : []), danger); // words are marked only where they are the cause
  return (
    <div className="min-w-0">
      <div lang={lang} dir={dir} data-lenis-prevent className={`script ${className}`}>
        {all.map((line, i) => line.hot
          ? <mark key={i} className="danger-line" tabIndex={0} title="This line raised the score">{line.pieces.map(piece)}</mark>
          : <span key={i}>{line.pieces.map(piece)}</span>)}
      </div>
      {all.some((line) => line.hot) && <p className="mt-3 text-caption text-ink-2"><span aria-hidden="true" className="danger-line">Red line</span>: this part raised the score most.</p>}
    </div>
  );
}

/** One plain answer to "why?". */
export function Why({ children }: { children: string }) {
  return <p dir="auto" className="max-w-[62ch] text-body"><strong>Why: </strong>{children}</p>;
}

/** Links shown so they cannot be clicked. The original can only be copied, as text (FR-48). */
export function Links({ text, submitted = [] }: { text: string; submitted?: string[] }) {
  const links = [...new Set([...linksIn(text), ...submitted])].slice(0, 20);
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!links.length) return null;
  return (
    <ul className="flex flex-col gap-2">
      {links.map((link) => (
        <li key={link} className="flex items-center justify-between gap-3">
          <bdi dir="ltr" className="number min-w-0 break-all text-caption">{defangLine(link)}</bdi>
          <button className="button button-quiet shrink-0" aria-label={`Copy the original link ${defangLine(link)}`}
            onClick={async () => {
              await navigator.clipboard.writeText(link).catch(() => undefined);
              setCopied(link);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setCopied(null), 1500);
            }}>
            {copied === link ? "Copied" : "Copy"}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Loading({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-sheet bg-sheet" />)}
    </div>
  );
}
