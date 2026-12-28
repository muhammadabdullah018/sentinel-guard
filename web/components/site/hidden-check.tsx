"use client";

import { useId, useMemo, useState } from "react";
import { defang, glow, linksIn } from "@/lib/marks";

// An example made for this page: two Cyrillic letters, two zero-width spaces and one link.
const EXAMPLE = "Your Pаypal account is on h\u200bold. Confirm your d\u200betails within 24 hours: https://pаypal-verify.example/login";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The one live thing on the page. It runs in the browser with the product's own code: hidden
 * characters and look-alike letters are marked, and links are defanged. Nothing is sent anywhere.
 */
export function HiddenCheck() {
  const [text, setText] = useState(EXAMPLE);
  const id = useId();
  const pieces = useMemo(() => glow(defang(text.slice(0, 2000))), [text]);
  const hidden = pieces.filter((p) => p.kind === "hidden").length;
  const lookAlike = pieces.filter((p) => p.kind === "look-alike").reduce((n, p) => n + [...p.text].length, 0);

  return (
    <div className="check" data-reveal>
      <label htmlFor={id} className="check-label">Your message</label>
      <textarea id={id} className="check-field" value={text} maxLength={2000} rows={3} spellCheck={false} data-lenis-prevent onChange={(e) => setText(e.target.value)} />
      <p className="check-out" dir="auto">
        {pieces.map((p, i) =>
          p.kind === "hidden" ? <i key={i} className="hid" role="img" aria-label="hidden character" />
          : p.kind === "look-alike" ? <mark key={i} title="A letter borrowed from another alphabet">{p.text}</mark>
          : <span key={i}>{p.text}</span>,
        )}
      </p>
      <div className="check-foot">
        <span role="status">
          {count(hidden, "hidden character", "hidden characters")}, {count(lookAlike, "borrowed letter", "borrowed letters")}, {count(linksIn(text).length, "link", "links")} made safe to read.
        </span>
        <button type="button" className="check-clear" onClick={() => setText(text ? "" : EXAMPLE)}>{text ? "Clear" : "Show the example"}</button>
      </div>
    </div>
  );
}
