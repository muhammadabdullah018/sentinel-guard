"use client";

import { useState } from "react";

/** The cut panel of the hero: true facts pass slowly. It can be stopped, and stands still with reduced motion. */
export function Marquee({ facts }: { facts: string[] }) {
  const [still, setStill] = useState(false);
  const list = (copy: boolean) => (
    <ul className="facts" aria-hidden={copy || undefined}>{facts.map((f) => <li key={f}>{f}</li>)}</ul>
  );
  return (
    <div className="ticker" data-still={still}>
      <div className="ticker-window"><div className="ticker-track">{list(false)}{list(true)}</div></div>
      <button type="button" className="ticker-stop" onClick={() => setStill(!still)}>{still ? "Play" : "Pause"}<span className="visually-hidden"> the line of facts</span></button>
    </div>
  );
}
