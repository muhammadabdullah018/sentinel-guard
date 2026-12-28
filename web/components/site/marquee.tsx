"use client";

import { useEffect, useState } from "react";

const EVERY_MS = 4800;

/** The cut panel of the hero: one true fact at a time, changed by a slanted wipe. With reduced motion the first few stand still. */
export function Marquee({ facts }: { facts: string[] }) {
  const [still, setStill] = useState(false);
  const [at, setAt] = useState(0);
  const [last, setLast] = useState(-1);
  useEffect(() => {
    if (still || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      setLast(at);
      setAt((at + 1) % facts.length);
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [still, at, facts.length]);
  return (
    <div className="ticker">
      <ul className="facts">
        {facts.map((f, i) => <li key={f} data-state={i === at ? "on" : i === last ? "out" : undefined}>{f}</li>)}
      </ul>
      <button type="button" className="ticker-stop" onClick={() => setStill(!still)}>{still ? "Play" : "Pause"}<span className="visually-hidden"> the changing facts</span></button>
    </div>
  );
}
