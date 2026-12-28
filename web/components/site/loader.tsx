"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MARK_SVG } from "./mark";

// WebGL is fetched only for the loader, after the page itself has painted.
const GlassIconReveal = dynamic(() => import("@/components/ui/liquid-glass-logo-reveal").then((m) => m.GlassIconReveal), { ssr: false });

const SEEN = "sg-intro-seen";
const SHOW_MS = 2500; // the reveal settles in about 2.3 s

/**
 * The opening: the mark forms in glass on paper, then the curtain lifts. Once per visit, never with
 * reduced motion, skippable, and lifted by CSS alone (at 3 s) if scripts never run.
 */
export function Loader() {
  const [state, setState] = useState<"play" | "leave" | "gone">("play");
  const [colours, setColours] = useState<{ paper: string; ink: string } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("js");
    if (root.dataset.intro === "skip") return setState("gone");
    const css = getComputedStyle(document.querySelector("[data-world='site']")!);
    setColours({ paper: css.getPropertyValue("--site-paper").trim(), ink: css.getPropertyValue("--site-ink").trim() });
    const leave = setTimeout(() => setState("leave"), SHOW_MS);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setState("leave");
    addEventListener("keydown", onKey);
    return () => {
      clearTimeout(leave);
      removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (state === "play") return;
    try {
      sessionStorage.setItem(SEEN, "1");
    } catch {
      // private mode: the loader may show again, which is harmless
    }
    if (state === "leave") {
      const gone = setTimeout(() => setState("gone"), 600);
      return () => clearTimeout(gone);
    }
  }, [state]);

  if (state === "gone") return null;
  return (
    <div className="loader" data-state={state} aria-hidden={state === "leave"}>
      {colours && (
        <GlassIconReveal
          logo={MARK_SVG}
          look="light"
          label="Sentinel-Guard"
          loop={false}
          background={colours.paper}
          logoColor={colours.ink}
          logoScale={0.6}
          finalScale={0.78}
          className="loader-glass"
          tuning={{ startZoom: 1.8, glide: 1.1, present: 1.25 }}
        />
      )}
      <button type="button" className="loader-skip" onClick={() => setState("leave")}>
        Skip
      </button>
    </div>
  );
}
