"use client";

import { useState } from "react";

const CHECKS = ["Language", "Words", "Link"];

/** The rule, to try by hand: with any check off there is no verdict, only the error the API really gives. */
export function BreakIt({ verdict, score }: { verdict: string; score: string }) {
  const [on, setOn] = useState([true, true, true]);
  const whole = on.every(Boolean);
  return (
    <div className="breaker" data-whole={whole}>
      {CHECKS.map((name, i) => (
        <button key={name} type="button" role="switch" aria-checked={on[i]} className="breaker-row" onClick={() => setOn(on.map((v, j) => (j === i ? !v : v)))}>
          <span>{name}</span>
          <i aria-hidden="true" />
        </button>
      ))}
      <div className="breaker-out" role="status">
        <p className="breaker-word">{whole ? verdict : "No verdict"}</p>
        <p>{whole ? `Combined score ${score}` : "The request could not be analysed."}</p>
      </div>
    </div>
  );
}
