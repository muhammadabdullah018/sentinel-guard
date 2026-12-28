"use client";

import { useGSAP } from "@gsap/react";
import { useRef } from "react";
import { gsap, ScrollTrigger } from "./gsap";
import { metalStage, slicePoint, type Chapter } from "./metal";

// home.css uses the same question to pin the scenes. Everyone else gets a plain page of sections.
const PINNED = "(min-width: 900px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)";

/** Where the four pinned scenes start, in screens after the stage is pinned. */
const SCENES = { message: 0, slot: 1.1, checks: 1.9, verdict: 3.4, end: 3.9 };

/** When the dot rests on something in a pinned scene, in the same screens. Between rests it travels. */
const RESTS: [string, number, number][] = [
  ["mark-1", 0.3, 0.38], ["mark-2", 0.5, 0.58], ["mark-3", 0.7, 0.98], ["slot", 1.48, 1.72],
  ["check-0", 2.02, 2.3], ["check-1", 2.45, 2.72], ["check-2", 2.87, 3.25], ["verdict", 3.62, 3.95],
];

const DOT = 12; // the size of the dot in home.css
const smooth = gsap.parseEase("power2.inOut");
const clamp = gsap.utils.clamp(0, 1);

/** The middle of an element inside the stage as laid out, whatever its transforms are at the moment. */
function spot(e: HTMLElement, within: HTMLElement) {
  let x = e.offsetWidth / 2, y = e.offsetHeight / 2;
  for (let p: HTMLElement | null = e; p && p !== within; p = p.offsetParent as HTMLElement | null) (x += p.offsetLeft), (y += p.offsetTop);
  return { x, y };
}

type Rest = { el: HTMLElement; from: number; to: number };

/** One driver for the whole story: the pinned scenes, the metal behind them, and the dot that leads the reader. */
export function Story({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const el = <T extends HTMLElement>(q: string) => root.current!.querySelector<T>(q)!;
      const all = (q: string) => gsap.utils.toArray<HTMLElement>(q, root.current);
      const film = el(".film");

      gsap.matchMedia().add(PINNED, () => {
        root.current!.dataset.live = "";
        const traveller = el(".traveller"), thread = el(".thread-line"), lines = all(".thread-slice"), finds = all(".find");
        const paper = el(".paper"), sheet = el(".sheet-point");

        /* The scenes. The timeline starts one screen before the pin, so 1 is added to every time. */
        const at = (screens: number) => screens + 1;
        const tl = gsap.timeline({
          defaults: { ease: "power2.out", duration: 0.2 },
          scrollTrigger: { trigger: film, start: "top bottom", end: "bottom bottom", scrub: true, invalidateOnRefresh: true },
        });
        const enter = (q: string, t: number) => tl.fromTo(q, { opacity: 0, y: 28 }, { opacity: 1, y: 0 }, at(t));
        const exit = (q: string, t: number) => tl.to(q, { opacity: 0, y: -28, ease: "power2.in", duration: 0.14 }, at(t));

        tl.fromTo(paper, { yPercent: 40, rotateX: 42, transformPerspective: 1400 }, { yPercent: 0, rotateX: 0, duration: 0.9 }, at(-0.75));
        [0.36, 0.56, 0.76].forEach((t, i) => tl.fromTo(all(".hid")[i], { "--on": 0 }, { "--on": 1, duration: 0.06 }, at(t)));
        tl.fromTo(".paper-found", { opacity: 0 }, { opacity: 1, duration: 0.1 }, at(0.82));
        exit(".scene-message .scene-copy", 1.02);
        // The page hands its sheet to the metal scene, which carries it through the slot.
        tl.to(paper, {
          x: () => spot(sheet, film).x - spot(paper, film).x,
          y: () => spot(sheet, film).y - spot(paper, film).y,
          scale: 0.72, rotate: -13, skewX: -6, ease: "power2.inOut", duration: 0.2,
        }, at(1.04)).to(paper, { opacity: 0, duration: 0.08 }, at(1.18));
        enter(".scene-slot .scene-copy", 1.42);
        exit(".scene-slot .scene-copy", 1.8);

        tl.fromTo(".scene-slot .scene-still", { opacity: 0 }, { opacity: 1 }, at(1.2)).to(".scene-slot .scene-still", { opacity: 0 }, at(1.75));
        tl.fromTo(".checks .scene-still", { opacity: 0 }, { opacity: 1 }, at(1.9));

        enter(".checks > .title", SCENES.checks);
        finds.forEach((f, i) => tl.fromTo(f, { opacity: 0 }, { opacity: 1, duration: 0.14 }, at(1.98 + i * 0.42)));
        tl.fromTo(".join", { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: 0.14 }, at(3.04));
        exit(".checks", 3.32);

        enter(".scene-verdict .scene-copy", 3.44);
        tl.fromTo(".window", { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 0.24 }, at(3.42));
        tl.fromTo(".scale-score", { "--go": 0 }, { "--go": 1, duration: 0.22, ease: "power2.inOut" }, at(3.5));
        tl.set({}, {}, at(SCENES.end));

        /* The dot and the metal follow the same scroll position. */
        let rests: Rest[] = [];
        let chapters: { name: Chapter; from: number; to: number }[] = [];
        const measure = () => {
          const vh = innerHeight, top = (e: Element) => e.getBoundingClientRect().top + scrollY, start = top(film);
          const find = (name: string) => el(`[data-dot="${name}"]`);
          rests = [
            { el: find("hero"), from: -1, to: vh * 0.06 },
            ...RESTS.map(([name, from, to]) => ({ el: find(name), from: start + from * vh, to: start + to * vh })),
          ];
          // Below the film the dot goes to the next marked place while that place rises from the edge of the screen to its lower third.
          const last = ScrollTrigger.maxScroll(window);
          for (const e of all("[data-dot]").filter((d) => !film.contains(d) && d.dataset.dot !== "hero")) {
            const before = rests[rests.length - 1];
            const from = Math.min(top(e) - vh * 0.68, last);
            before.to = Math.min(Math.max(from - vh * 0.34, before.from + vh * 0.04, before.to === Infinity ? 0 : before.to), from - 1);
            rests.push({ el: e, from, to: Infinity });
          }
          const pinned = (["message", "slot", "checks", "verdict"] as const).map((name, i, a) => ({
            name, from: start + SCENES[name] * vh, to: start + SCENES[a[i + 1] ?? "end"] * vh,
          }));
          // Outside the pinned part a chapter lasts from its section reaching the middle of the screen to the next one doing so.
          const free = all("[data-chapter]").filter((s) => !film.contains(s) && s.dataset.chapter !== "hero")
            .map((s) => ({ name: s.dataset.chapter as Chapter, from: top(s) - vh * 0.6, to: top(s) + s.offsetHeight - vh * 0.6 }));
          free[free.length - 1].to = Math.min(free[free.length - 1].to, ScrollTrigger.maxScroll(window));
          chapters = [{ name: "hero", from: 0, to: start }, ...pinned, ...free];
        };

        const stretch = (line: HTMLElement, ax: number, ay: number, bx: number, by: number, opacity: number) => {
          line.style.opacity = String(opacity);
          if (opacity) line.style.transform = `translate(${ax}px, ${ay}px) rotate(${Math.atan2(by - ay, bx - ax)}rad) scaleX(${Math.hypot(bx - ax, by - ay)})`;
        };
        const centre = (e: HTMLElement) => {
          const r = e.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.max(r.width, 4) };
        };

        const place = () => {
          if (!rests.length) return;
          const y = scrollY;
          const chapter = [...chapters].reverse().find((c) => y >= c.from) ?? chapters[0];
          metalStage.to(chapter.name, clamp((y - chapter.from) / (chapter.to - chapter.from)));

          const i = Math.max(0, rests.findLastIndex((r) => y >= r.from));
          const here = rests[i], next = rests[i + 1];
          const a = centre(here.el);
          let dot = a, taut = 0;
          if (next && y > here.to) {
            const p = clamp((y - here.to) / (next.from - here.to)), k = smooth(p), b = centre(next.el);
            const mix = (m: number, n: number, q = k) => m + (n - m) * q;
            dot = { x: mix(a.x, b.x), y: mix(a.y, b.y), size: mix(a.size, b.size) + Math.sin(Math.PI * p) * 3 };
            taut = Math.min(1, p * 5, (1 - p) * 5);
            stretch(thread, mix(a.x, b.x, k * k), 0, dot.x, dot.y, taut); // the top of the thread follows late, so it swings
          }
          if (!taut) stretch(thread, dot.x, 0, dot.x, dot.y, 0);
          traveller.style.transform = `translate(${dot.x}px, ${dot.y}px) scale(${dot.size / DOT})`;

          // One line at a time, from the check being read to its slice. All three stay when the scores join.
          const inChecks = chapter.name === "checks", joined = Number(getComputedStyle(el(".join")).opacity);
          lines.forEach((line, n) => {
            const to = inChecks ? slicePoint(n) : null;
            const from = finds[n].getBoundingClientRect();
            const shown = (e?: Element) => (e ? Number(getComputedStyle(e).opacity) : 0);
            const seen = inChecks ? shown(finds[n]) * shown(el(".checks")) * Math.max(joined, 1 - shown(finds[n + 1])) : 0;
            stretch(line, from.right + 12, from.top + 16, to?.x ?? 0, to?.y ?? 0, to ? seen : 0);
          });
        };

        const whole = ScrollTrigger.create({
          start: 0, end: "max", refreshPriority: -1,
          onUpdate: place,
          onRefresh: () => { measure(); place(); },
        });
        measure();
        place();
        // The metal settles a little after the scroll has stopped, so the lines follow every drawn frame.
        const rest = metalStage.onDraw(place);

        return () => {
          rest();
          whole.kill();
          delete root.current?.dataset.live;
        };
      });
    },
    { scope: root },
  );

  return <div ref={root} className="story">{children}</div>;
}
