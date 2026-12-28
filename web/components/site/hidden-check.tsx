"use client";

import { useId, useMemo, useState } from "react";
import { defang, glow, linksIn } from "@/lib/marks";

// An example made for this page: two Cyrillic letters, two zero-width spaces and one link.
const EXAMPLE = "Your Pаypal account is on h\u200bold. Confirm your d\u200betails within 24 hours: https://pаypal-verify.example/login";

/**
 * The one live thing on the page. It runs in the browser with the product's own code: hidden
 * characters and look-alike letters glow, and links are defanged. Nothing is sent anywhere.
 */
export function HiddenCheck() {
  const [text, setText] = useState(EXAMPLE);
  const id = useId();
  const pieces = useMemo(() => glow(defang(text.slice(0, 2000))), [text]);
  const hidden = pieces.filter((p) => p.kind === "hidden").length;
  const lookAlike = pieces.filter((p) => p.kind === "look-alike").reduce((n, p) => n + [...p.text].length, 0);
  const links = linksIn(text).length;

  return (
    <div className="check" data-ui>
      <div className="check-head">
        <h3 className="check-title">Check a message</h3>
        <span className="check-local">Runs in your browser</span>
      </div>
      <label htmlFor={id} className="check-label">Message</label>
      <textarea
        id={id}
        className="check-field"
        value={text}
        maxLength={2000}
        rows={4}
        spellCheck={false}
        data-lenis-prevent
        onChange={(e) => setText(e.target.value)}
      />
      <p className="check-out">
        {pieces.map((p, i) =>
          p.kind === "hidden" ? (
            <span key={i} className="hidden-char" role="img" aria-label="hidden character" />
          ) : p.kind === "look-alike" ? (
            <mark key={i} className="look-alike" title="Look-alike letter from another alphabet">{p.text}</mark>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
      <p className="check-count" aria-live="polite">
        {hidden} hidden {hidden === 1 ? "character" : "characters"}, {lookAlike} look-alike {lookAlike === 1 ? "letter" : "letters"},{" "}
        {links} {links === 1 ? "link" : "links"} made safe to read.
      </p>
      <div className="check-actions">
        <button type="button" className="btn btn-quiet" onClick={() => setText("")}>
          Clear
        </button>
        <a className="btn btn-ink" href="/login">
          Sign in to scan it
        </a>
      </div>
    </div>
  );
}
