import { Fragment } from "react";
import { LANGUAGES, LINK_REASONS, score, script } from "@/lib/format";
import { defangLine, linksIn, split } from "@/lib/marks";
import type { Sample } from "./data";

/** Small pieces of the product drawn for the site. The messages and the scores in them are real. */

/** A defanged link may break after a slash and before its # part, not inside a word. */
export const Breakable = ({ link }: { link: string }) =>
  link.split(/(?<=\/)(?!\/)|(?=#)/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);

/** A message as plain text: links defanged, the words the model used marked. */
export function MessageText({ m, marks = true }: { m: Sample; marks?: boolean }) {
  return (
    <p className="pg-message" {...script(m.language)}>
      {split(m.message, marks ? m.indicators.text : []).map((p, i) =>
        p.link ? <span key={i} className="pg-link" dir="ltr"><Breakable link={p.text} /></span> : p.reason !== undefined ? <mark key={i}>{p.text}</mark> : p.text,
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
export const linkOf = (m: Sample) => linksIn(m.message).map(defangLine)[0] ?? "";
/** What the link model weighed most. A link without digits can count for that, and then it must say so. */
export const reasonsOf = (m: Sample) =>
  m.indicators.url.map((k) => (k === "digit_ratio" && !/\d/.test(linkOf(m)) ? "No digits in the link" : LINK_REASONS[k] ?? k));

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
