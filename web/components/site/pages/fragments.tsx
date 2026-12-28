import { LANGUAGES, LINK_REASONS, score, script } from "@/lib/format";
import { defangLine, linksIn, split } from "@/lib/marks";
import type { Sample } from "./data";

/** Small pieces of the product drawn for the site. The messages and the scores in them are real. */

/** A message as plain text: links defanged, the words the model used marked. */
export function MessageText({ m, marks = true }: { m: Sample; marks?: boolean }) {
  return (
    <p className="pg-message" {...script(m.language)}>
      {split(m.message, marks ? m.indicators.text : []).map((p, i) =>
        p.link ? <span key={i} className="pg-link" dir="ltr">{p.text}</span> : p.reason !== undefined ? <mark key={i}>{p.text}</mark> : p.text,
      )}
    </p>
  );
}

export function Meter({ name, value }: { name: string; value: number | null }) {
  return (
    <div className="pg-meter">
      <span>{name}</span>
      <span className="figure">{value === null ? "No URL" : score(value)}</span>
      <span className="pg-meter-line" aria-hidden="true">{value !== null && <i data-grow="" style={{ inlineSize: `${Math.max(value * 100, 0.5)}%` }} />}</span>
    </div>
  );
}

export const Verdict = ({ children }: { children: string }) => <span className="pg-verdict" data-verdict={children}>{children}</span>;
export const languageOf = (m: Sample) => LANGUAGES[m.detected] ?? m.detected;
export const reasonsOf = (m: Sample) => m.indicators.url.map((k) => LINK_REASONS[k] ?? k);
export const linkOf = (m: Sample) => linksIn(m.message).map(defangLine)[0] ?? "";

/** The score on a line from 0 to 1, with the two limits. */
export function Scale({ value, suspicious, malicious }: { value: number; suspicious: number; malicious: number }) {
  return (
    <div className="pg-scale" role="img" aria-label={`Combined score ${score(value)}. Suspicious from ${suspicious}, Malicious above ${malicious}.`}>
      <i className="pg-scale-zone" style={{ insetInlineStart: `${malicious * 100}%` }} />
      <i className="pg-scale-tick" style={{ insetInlineStart: `${suspicious * 100}%` }}><b>Suspicious from {suspicious}</b></i>
      <i className="pg-scale-tick pg-scale-tick-up" style={{ insetInlineStart: `${malicious * 100}%` }}><b>Malicious above {malicious}</b></i>
      <i className="pg-scale-dot" style={{ insetInlineStart: `${value * 100}%` }} />
    </div>
  );
}
