"use client";

import { useEffect, useState } from "react";
import { metalStage } from "./metal";

const CHECKS = ["Language", "Words", "Link"];

/** The rule, to try by hand: with any check off the slot in the metal shuts and there is no verdict, only the error the API really gives. */
export function BreakIt({ verdict, score }: { verdict: string; score: string }) {
  const [on, setOn] = useState([true, true, true]);
  const whole = on.every(Boolean);
  useEffect(() => {
    metalStage.whole(whole);
    return () => metalStage.whole(true);
  }, [whole]);
  return (
    <div className="breaker" data-whole={whole}>
      {CHECKS.map((name, i) => (
        <button key={name} type="button" role="switch" aria-checked={on[i]} className="breaker-row" onClick={() => setOn(on.map((v, j) => (j === i ? !v : v)))}>
          <i aria-hidden="true" />
          <span className="breaker-name">{name}</span>
          <span className="breaker-state">{on[i] ? "Answers" : "No answer"}</span>
        </button>
      ))}
      <div className="breaker-out" role="status">
        <p className="breaker-word">{whole ? verdict : "No verdict"}</p>
        <p>{whole ? `Combined score ${score}` : "The request could not be analysed."}</p>
      </div>
    </div>
  );
}
