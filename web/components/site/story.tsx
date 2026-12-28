"use client";

import { useGSAP } from "@gsap/react";
import { useRef } from "react";
import { gsap, ScrollTrigger } from "./gsap";
import { metalStage, slicePoint, type Chapter } from "./metal";

// home.css uses the same question to pin the scenes. Everyone else gets a plain page of sections.
const PINNED = "(min-width: 900px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)";

/** Where the four pinned scenes start, in screens after the stage is pinned. */
const SCENES = { message: 0, slot: 1.1, checks: 1.9, verdict: 3.4, end: 4.2 };

/** When the dot rests on something in a pinned scene, in the same screens. Between rests it travels. */
const RESTS: [string, number, number][] = [
  ["mark-1", 0.3, 0.38], ["mark-2", 0.5, 0.58], ["mark-3", 0.7, 1.26], ["slot", 1.5, 1.88],
  ["check-0", 2.08, 2.3], ["check-1", 2.45, 2.72], ["check-2", 2.87, 3.46], ["verdict", 3.8, 4.25],
];
const TRAVEL = 0.24; // screens of scroll the dot needs from one rest to the next, below the film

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
type Spot = { x: number; y: number; size: number };

/**
 * The way from one rest to the next, around the words: up out of a heading, along the free strip above it, down the margin,
 * and the same way in again. Inside the letter the strips are the gaps between its lines and the margin is its own padding.
 */
function route(a: HTMLElement, b: HTMLElement, from: Spot, to: Spot, root: HTMLElement) {
  const name = (e: HTMLElement) => e.dataset.dot!, letter = (e: HTMLElement) => e.closest(".paper");
  if (name(b) === "slot") return { lane: null, way: [from, to] };
  const box = root.querySelector(".hero-copy")!.getBoundingClientRect(), columns = root.querySelector(".film .scene-in")!.getBoundingClientRect();
  const lane = !letter(b) ? box.left - 15 // the margin, where the points of the lists hang too
    : letter(a) ? letter(b)!.getBoundingClientRect().left + 18
    : columns.left + columns.width * 0.46; // the empty column between a heading and its card
  const strip = (e: HTMLElement, at: Spot, side: -1 | 1) => {
    if (letter(e)) return at.y + side * 0.8 * parseFloat(getComputedStyle(e).fontSize);
    const above = lane < at.x - 4 && e.closest(".title, .title-hero, .window-verdict, .lang");
    return above ? above.getBoundingClientRect().top - (above.matches(".lang") ? 0 : 12) : at.y;
  };
  const out = strip(a, from, 1), into = strip(b, to, -1);
  return { lane, way: [from, { x: from.x, y: out }, { x: lane, y: out }, { x: lane, y: into }, { x: to.x, y: into }, to] };
}

/** The point at a share of a path made of straight pieces. */
function along(way: { x: number; y: number }[], share: number) {
  const parts = way.slice(1).map((p, i) => Math.hypot(p.x - way[i].x, p.y - way[i].y));
  let left = share * parts.reduce((sum, l) => sum + l, 0);
  for (let i = 0; i < parts.length; i++) {
    if (left <= parts[i] && parts[i]) return { x: way[i].x + (way[i + 1].x - way[i].x) * (left / parts[i]), y: way[i].y + (way[i + 1].y - way[i].y) * (left / parts[i]) };
    left -= parts[i];
  }
  return way[way.length - 1];
}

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
        enter(".scene-slot .scene-copy", 1.38); // the letter still lies here before
        exit(".scene-slot .scene-copy", 1.8);

        tl.fromTo(".scene-slot .scene-still", { opacity: 0 }, { opacity: 1 }, at(1.2)).to(".scene-slot .scene-still", { opacity: 0 }, at(1.75));
        tl.fromTo(".checks .scene-still", { opacity: 0 }, { opacity: 1 }, at(1.9));

        enter(".checks > .title", SCENES.checks);
        finds.forEach((f, i) => tl.fromTo(f, { opacity: 0 }, { opacity: 1, duration: 0.14 }, at(1.98 + i * 0.42)));
        tl.fromTo(".join", { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: 0.14 }, at(3.04));
        exit(".checks", 3.32);

        // One text at a time: the checks are gone before the answer comes. The panel is never see-through, a slanted cut uncovers it.
        enter(".scene-verdict .scene-copy", 3.48);
        tl.fromTo(".window", { opacity: 1, clipPath: "polygon(0% 0%, 0% 0%, -30% 100%, 0% 100%)" }, { clipPath: "polygon(0% 0%, 130% 0%, 100% 100%, 0% 100%)", duration: 0.26, ease: "power1.inOut" }, at(3.6));
        tl.fromTo(".scale-score", { "--go": 0 }, { "--go": 1, duration: 0.22, ease: "power2.inOut" }, at(3.76));
        tl.set({}, {}, at(SCENES.end));

        /* The dot and the metal follow the same scroll position. */
        let rests: Rest[] = [];
        let chapters: { name: Chapter; from: number; to: number }[] = [];
        const measure = () => {
          const vh = innerHeight, top = (e: Element) => e.getBoundingClientRect().top + scrollY, start = top(film);
          const find = (name: string) => el(`[data-dot="${name}"]`);
          rests = [
            { el: find("hero"), from: -1, to: vh * 0.3 },
            ...RESTS.map(([name, from, to]) => ({ el: find(name), from: start + from * vh, to: start + to * vh })),
          ];
          // Below the film the dot goes to the next marked place while that place rises from the edge of the screen to its lower third.
          const last = ScrollTrigger.maxScroll(window);
          for (const e of all("[data-dot]").filter((d) => !film.contains(d) && d.dataset.dot !== "hero")) {
            const before = rests[rests.length - 1];
            const from = Math.min(top(e) - vh * 0.68, last);
            before.to = Math.min(Math.max(from - vh * TRAVEL, before.from + vh * 0.04, before.to === Infinity ? 0 : before.to), from - 1);
            rests.push({ el: e, from, to: Infinity });
          }
          const pinned = (["message", "slot", "checks", "verdict"] as const).map((name, i, a) => ({
            name, from: start + SCENES[name] * vh, to: start + SCENES[a[i + 1] ?? "end"] * vh,
          }));
          // Outside the pinned part a chapter lasts from its section reaching the middle of the screen to the next one doing so.
          // The last one starts as soon as its section shows, because nothing else is on the screen then.
          const free = all("[data-chapter]").filter((s) => !film.contains(s) && s.dataset.chapter !== "hero")
            .map((s) => ({ name: s.dataset.chapter as Chapter, from: top(s) - vh * (s.dataset.chapter === "close" ? 0.95 : 0.6), to: top(s) + s.offsetHeight - vh * 0.6 }));
          free[free.length - 1].to = Math.min(free[free.length - 1].to, ScrollTrigger.maxScroll(window));
          chapters = [{ name: "hero", from: 0, to: start }, ...pinned, ...free];
        };

        const stretch = (line: HTMLElement, ax: number, ay: number, bx: number, by: number, opacity: number) => {
          line.style.opacity = String(opacity);
          if (opacity) line.style.transform = `translate(${ax}px, ${ay}px) rotate(${Math.atan2(by - ay, bx - ax)}rad) scaleX(${Math.hypot(bx - ax, by - ay)})`;
        };
        const centre = (e: HTMLElement): Spot => {
          const r = e.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.max(r.width, 5) };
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
            const { lane, way } = route(here.el, next.el, a, b, root.current!);
            dot = { ...along(way, k), size: a.size + (b.size - a.size) * k };
            // The thread is only seen while the dot hangs in the free strip, so it never crosses a line of text.
            taut = Math.min(1, p * 5, (1 - p) * 5) * (lane === null ? 0 : clamp(1 - Math.abs(dot.x - lane) / 60));
            stretch(thread, dot.x, 0, dot.x, dot.y, taut);
          }
          if (!taut) stretch(thread, dot.x, 0, dot.x, dot.y, 0);
          // A heading keeps its own full stop. It only steps aside while the traveller is about to land on it or has just left.
          const share = next && y > here.to ? clamp((y - here.to) / (next.from - here.to)) : 0;
          rests.forEach(({ el: e }, n) => { e.style.opacity = (n === i && share && share < 0.4) || (n === i + 1 && share > 0.6) ? "0" : ""; });
          traveller.style.transform = `translate(${dot.x}px, ${dot.y}px) scale(${dot.size / DOT})`;

          // One line at a time, from the check being read to its slice. It goes when the scores join, so the sum stands alone.
          const inChecks = chapter.name === "checks", joined = Number(getComputedStyle(el(".join")).opacity);
          lines.forEach((line, n) => {
            const to = inChecks ? slicePoint(n) : null;
            const from = finds[n].getBoundingClientRect();
            const shown = (e?: Element) => (e ? Number(getComputedStyle(e).opacity) : 0);
            const seen = inChecks ? shown(finds[n]) * shown(el(".checks")) * (1 - joined) * (1 - shown(finds[n + 1])) : 0;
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
          rests.forEach(({ el: e }) => { e.style.opacity = ""; });
          delete root.current?.dataset.live;
        };
      });
    },
    { scope: root },
  );

  return <div ref={root} className="story">{children}</div>;
}
