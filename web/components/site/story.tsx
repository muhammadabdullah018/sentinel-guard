"use client";

import { useGSAP } from "@gsap/react";
import { Fragment, useRef, useState } from "react";
import { gsap, ScrollTrigger } from "./gsap";
import { glow } from "@/lib/marks";
import { IsoField } from "./iso-field";

const REDUCE = "(prefers-reduced-motion: reduce)";
const MOVE = "(prefers-reduced-motion: no-preference)";

/* ------------------------------------------------------------------------------------------------ */

/**
 * The message, its words scattered, drawn back into place by the scroll. Its hidden characters are
 * found by the same glow() the product uses, and light up once the words have landed.
 */
export function WordAssembly({ text, children }: { text: string; children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const words = text.split(" ");

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOVE, () => {
        const els = gsap.utils.toArray<HTMLElement>(".assembly-word");
        const tl = gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top top", end: "bottom bottom", scrub: 0.7 } });
        tl.from(els, {
          x: () => gsap.utils.random(-46, 46) + "vw",
          y: () => gsap.utils.random(-38, 38) + "vh",
          rotate: () => gsap.utils.random(-28, 28),
          opacity: 0.12,
          duration: 1,
          ease: "power3.out",
          stagger: { each: 0.012, from: "random" },
        })
          .from(".assembly-mark", { scale: 0, opacity: 0, duration: 0.15, stagger: 0.05 }, ">")
          .to({}, { duration: 0.5 }); // hold the settled message before the chapter lets go
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} className="chapter chapter-assembly" aria-labelledby="assembly-title">
      <div className="chapter-stage">
        {children}
        <p className="assembly-text" lang="en">
          {words.map((w, i) => {
            return (
              <Fragment key={i}>
                <span className="assembly-word">
                  {glow(w).map((p, j) =>
                    p.kind === "hidden" ? <span key={j} className="assembly-mark" role="img" aria-label="hidden character" /> : p.text,
                  )}
                </span>{" "}
              </Fragment>
            );
          })}
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------ */

export type Step = { name: string; text: string };

/** One reading, five parts: the centre block sends a signal line to each part as the steps advance. */
export function ReadingHub({ steps, children }: { steps: Step[]; children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);

  useGSAP(
    () => {
      const bar = root.current!.querySelector<HTMLElement>(".hub-progress span")!;
      const mm = gsap.matchMedia();
      mm.add(MOVE, () => {
        ScrollTrigger.create({
          trigger: root.current, start: "top top", end: "bottom bottom",
          onUpdate: (self) => {
            gsap.set(bar, { scaleX: self.progress });
            setActive(Math.min(steps.length - 1, Math.floor(self.progress * steps.length)));
          },
        });
      });
      mm.add(REDUCE, () => gsap.set(bar, { scaleX: 1 }));
    },
    { scope: root },
  );

  return (
    <section ref={root} id="hub" className="chapter chapter-hub" aria-labelledby="hub-title">
      <div className="chapter-stage hub-stage">
        <div className="hub-copy">{children}</div>
        <IsoField scene="hub" className="hub-canvas" pinned="#hub" start="top top" end="bottom bottom" />
        <div className="hub-steps">
          <div className="hub-progress" aria-hidden="true"><span /></div>
          <ol>
            {steps.map((s, i) => (
              <li key={s.name} data-active={i <= active} aria-current={i === active ? "step" : undefined}>
                <span className="hub-step-name">{s.name}</span>
                <span className="hub-step-text">{s.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------ */

/** Four sheets of one reading, fanned out in 3D: they flatten, and lift away one by one to the verdict. */
export function LayerStack({ children, sheets }: { children: React.ReactNode; sheets: React.ReactNode[] }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOVE, () => {
        const layers = gsap.utils.toArray<HTMLElement>(".layer");
        const tl = gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top top", end: "bottom bottom", scrub: 0.8 } });
        tl.fromTo(".layer-scene", { rotateX: 56, rotateZ: -36, scale: 0.86 }, { rotateX: 0, rotateZ: 0, scale: 1, duration: 1, ease: "power2.inOut" }, 0.35);
        // The message is in front; each sheet lifts away in turn until only the verdict is left.
        layers.forEach((l, i) => {
          tl.fromTo(l, { z: i * -110 }, { z: 0, duration: 0.9, ease: "power2.inOut" }, 0.35);
          if (i < layers.length - 1) tl.to(l, { yPercent: -120, duration: 0.2, ease: "power2.in" }, 0.6 + i * 0.24).set(l, { autoAlpha: 0 });
        });
        tl.to({}, { duration: 0.4 }); // hold on the verdict
        tl.from(".layer-caption", { opacity: 0, y: 12, stagger: 0.08, duration: 0.2 }, 0);
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} className="chapter chapter-layers" aria-labelledby="layers-title">
      <div className="chapter-stage layers-stage">
        <div className="layers-copy">{children}</div>
        <div className="layer-view" aria-hidden="false">
          <div className="layer-scene">
            {sheets.map((s, i) => (
              <div key={i} className="layer" style={{ zIndex: sheets.length - i }}>
                {s}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------ */

/**
 * A measured figure that rises into view once as it enters. It never counts: a number on this site is
 * only ever the measured one, so the digits are final from the first frame.
 */
export function CountUp({ value, decimals = 0, suffix = "" }: { value: number; decimals?: number; suffix?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const text = value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOVE, () => {
      gsap.from(el.current!.firstElementChild, {
        yPercent: 100, duration: 1.1, ease: "expo.out",
        scrollTrigger: { trigger: el.current, start: "top 92%", once: true },
      });
    });
  }, { scope: el });

  return (
    <span ref={el} className="figure-mask">
      <span>{text}</span>
    </span>
  );
}
