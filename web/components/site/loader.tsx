"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MARK_PATH } from "./mark";

const DRAWN_MS = 1500; // the CSS has drawn and filled the mark by then
const LIFT_MS = 1900; // home.css lifts the cover on its own at this moment
const MOVE_MS = 700;

/**
 * The opening: the outline of the mark is drawn, fills with metal, and moves to its place in the bar.
 * About 2.2 s, once per visit, home page only. CSS draws it and CSS lifts it; the script only adds the flight if it is ready in time.
 */
export function Loader() {
  const path = usePathname();
  const [show, setShow] = useState(path === "/welcome");
  const cover = useRef<HTMLDivElement>(null);
  const mark = useRef<SVGSVGElement>(null);
  const leave = useRef(() => {});

  useEffect(() => {
    if (!show) return;
    const site = cover.current!.closest<HTMLElement>(".site")!;
    if (site.dataset.intro === "skip") return setShow(false);
    const age = performance.now() - firstPaint();
    cover.current!.dataset.ready = ""; // from here on this script answers Skip, not intro-gate.js
    let left = false;
    leave.current = () => {
      if (left) return;
      left = true;
      const gone = () => {
        site.dataset.intro = "skip"; // going home again later in this visit does not replay it
        setShow(false);
      };
      try {
        sessionStorage.setItem("sg-intro-seen", "1");
      } catch {
        // private mode: the opening may show again, which is harmless
      }
      if (performance.now() - firstPaint() > LIFT_MS - 50) return gone();
      cover.current!.dataset.leaving = "";
      const from = mark.current!.getBoundingClientRect();
      const to = document.querySelector(".nav-mark")!.getBoundingClientRect();
      const ease = "cubic-bezier(0.76, 0, 0.24, 1)";
      mark.current!.animate(
        [{ transform: "none" }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})` }],
        { duration: MOVE_MS, easing: ease, fill: "forwards" },
      );
      cover.current!.querySelector(".opening-ground")!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MOVE_MS - 200, delay: 200, easing: "ease-in-out", fill: "forwards" });
      setTimeout(gone, MOVE_MS);
    };
    // The drawing starts at first paint, so a slow script does not make the reader wait longer.
    const timer = setTimeout(leave.current, Math.max(0, (age < LIFT_MS - 50 ? DRAWN_MS : LIFT_MS + 300) - age));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && leave.current();
    addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      removeEventListener("keydown", onKey);
    };
  }, [show]);

  if (!show) return null;
  return (
    <div ref={cover} className="opening">
      <div className="opening-ground" />
      <svg ref={mark} viewBox="0 0 120 100" className="opening-mark" aria-hidden="true">
        <defs>
          <clipPath id="opening-shape"><path d={MARK_PATH} /></clipPath>
          <linearGradient id="opening-metal" x1="0" y1="0" x2="1" y2="0.35">
            <stop offset="0" stopColor="#0C0D0E" /><stop offset="0.32" stopColor="#5C5F66" /><stop offset="0.46" stopColor="#F4F4F5" />
            <stop offset="0.6" stopColor="#6B6E76" /><stop offset="1" stopColor="#0C0D0E" />
          </linearGradient>
        </defs>
        <path className="opening-line" d={MARK_PATH} pathLength={1} />
        <g clipPath="url(#opening-shape)">
          <path className="opening-ink" d="M-40 0H156L128 100H-68Z" />
          <path className="opening-sheen" d="M-20 0H60L32 100H-48Z" fill="url(#opening-metal)" />
        </g>
      </svg>
      <button type="button" className="opening-skip" onClick={() => leave.current()}>Skip</button>
    </div>
  );
}

const firstPaint = () => performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? performance.now();
