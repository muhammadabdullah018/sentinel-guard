"use client";

import { useEffect, useRef } from "react";
import { gsap, ScrollTrigger } from "./gsap";

/**
 * An isometric field of paper cubes, drawn on one canvas. Scattered cubes (the loose words and links
 * of a message) assemble into ordered blocks (what the models actually read) as the section scrolls.
 * "hub" adds a centre block with signal lines out to the clusters. Decorative: hidden from readers.
 */

type Vec = [number, number, number];
type Cube = { from: Vec; to: Vec; size: number; delay: number };
type Scene = "stream" | "hub";

const COS = Math.cos(Math.PI / 6);
const SIN = Math.sin(Math.PI / 6);

function random(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** A rectangular stack of unit cubes, w by d by h, with its corner at `at`. */
function block(at: Vec, w: number, d: number, h: number): Vec[] {
  const out: Vec[] = [];
  for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) out.push([at[0] + x, at[1] + y, at[2] + z]);
  return out;
}

function build(scene: Scene): { cubes: Cube[]; hubs: Vec[] } {
  const rnd = random(scene === "stream" ? 231154 : 231150);
  const targets: Vec[] =
    scene === "stream"
      ? [...block([2, -6, 0], 4, 3, 2), ...block([9, -6, 0], 3, 3, 3), ...block([2, 1, 0], 3, 4, 1), ...block([8, 2, 0], 4, 2, 2), ...block([14, -3, 0], 3, 3, 2)]
      : [...block([-2, -2, 0], 4, 4, 4)];
  const hubs: Vec[] = [];
  if (scene === "hub") {
    // Five clusters on a ring around the centre block: the five steps of one reading.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const c: Vec = [Math.round(Math.cos(a) * 11), Math.round(Math.sin(a) * 11), 0];
      hubs.push([c[0] + 1, c[1] + 1, 1]);
      targets.push(...block(c, 2, 2, 1 + (i % 2)));
    }
  }
  const cubes = targets.map((to, i) => {
    const spread = scene === "stream" ? [-26 + rnd() * 22, -16 + rnd() * 30, rnd() * 9] : [to[0] * 2.2 + (rnd() - 0.5) * 14, to[1] * 2.2 + (rnd() - 0.5) * 14, 2 + rnd() * 10];
    return { from: spread as Vec, to, size: 0.55 + rnd() * 0.4, delay: scene === "stream" ? (i / targets.length) * 0.35 + rnd() * 0.15 : rnd() * 0.3 };
  });
  return { cubes, hubs };
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function IsoField({ scene, className, start = "top 80%", end = "bottom 40%", pinned }: {
  scene: Scene; className?: string; start?: string; end?: string; pinned?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const { cubes, hubs } = build(scene);
    const css = getComputedStyle(el);
    const colour = (name: string) => css.getPropertyValue(name).trim();
    const faces = { top: colour("--site-cube-top"), left: colour("--site-cube-left"), right: colour("--site-cube-right") };
    const signal = colour("--site-signal");
    // The stream's scatter is laid out for the wide hero; on a narrow one it would start off-screen,
    // so there the cubes start assembled and stay still.
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || (scene === "stream" && matchMedia("(max-width: 900px)").matches);
    let progress = reduce ? 1 : 0;
    let width = 0, height = 0, unit = 1, drift = 0, raf = 0, visible = false;

    // The stream's blocks sit right of their origin, so its origin moves left to keep them in frame.
    const originX = scene === "stream" ? 0.24 : 0.5;
    const project = ([x, y, z]: Vec): [number, number] => [width * originX + (x - y) * COS * unit, height * 0.5 + (x + y) * SIN * unit - z * unit];

    function cube(p: Vec, s: number) {
      const [cx, cy] = project(p);
      const w = COS * unit * s, h = SIN * unit * s, v = unit * s;
      ctx!.fillStyle = faces.top;
      ctx!.beginPath(); ctx!.moveTo(cx, cy - v); ctx!.lineTo(cx + w, cy - v + h); ctx!.lineTo(cx, cy - v + 2 * h); ctx!.lineTo(cx - w, cy - v + h); ctx!.fill();
      ctx!.fillStyle = faces.left;
      ctx!.beginPath(); ctx!.moveTo(cx - w, cy - v + h); ctx!.lineTo(cx, cy - v + 2 * h); ctx!.lineTo(cx, cy + 2 * h); ctx!.lineTo(cx - w, cy + h); ctx!.fill();
      ctx!.fillStyle = faces.right;
      ctx!.beginPath(); ctx!.moveTo(cx + w, cy - v + h); ctx!.lineTo(cx, cy - v + 2 * h); ctx!.lineTo(cx, cy + 2 * h); ctx!.lineTo(cx + w, cy + h); ctx!.fill();
    }

    function draw() {
      ctx!.clearRect(0, 0, width, height);
      const placed = cubes.map((c) => {
        const t = ease((progress - c.delay) / 0.55);
        const bob = (1 - t) * Math.sin(drift + c.delay * 20) * 0.35;
        const p: Vec = [lerp(c.from[0], c.to[0], t), lerp(c.from[1], c.to[1], t), lerp(c.from[2], c.to[2], t) + bob];
        return { p, s: lerp(c.size, 0.94, t) };
      });
      if (scene === "hub") {
        // Signal lines grow from the centre once the clusters have landed.
        const reach = ease((progress - 0.45) / 0.4);
        if (reach > 0) {
          const [ox, oy] = project([0, 0, 4]);
          ctx!.strokeStyle = signal;
          ctx!.lineWidth = 1.25;
          for (const h of hubs) {
            const [hx, hy] = project(h);
            ctx!.beginPath(); ctx!.moveTo(ox, oy); ctx!.lineTo(lerp(ox, hx, reach), lerp(oy, hy, reach)); ctx!.stroke();
          }
        }
      }
      placed.sort((a, b) => a.p[0] + a.p[1] + a.p[2] * 0.01 - (b.p[0] + b.p[1] + b.p[2] * 0.01));
      for (const { p, s } of placed) cube(p, s);
    }

    function resize() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      width = el.clientWidth; height = el.clientHeight;
      el.width = Math.round(width * dpr); el.height = Math.round(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      unit = Math.max(9, Math.min(width / (scene === "stream" ? 30 : 34), height / 18));
      draw();
    }

    // A slow idle drift while loose cubes are on screen; nothing runs once they have landed or are hidden.
    const loop = () => {
      drift += 0.012;
      draw();
      raf = visible && progress < 0.98 && !reduce ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => { if (!raf && visible && !reduce) raf = requestAnimationFrame(loop); };

    const ro = new ResizeObserver(resize);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
    io.observe(el);
    const trigger = reduce ? null : ScrollTrigger.create({
      trigger: pinned ? document.querySelector(pinned) : el, start, end, scrub: 0.6,
      onUpdate: (self) => { progress = self.progress; draw(); wake(); },
    });
    return () => { ro.disconnect(); io.disconnect(); trigger?.kill(); cancelAnimationFrame(raf); gsap.killTweensOf(el); };
  }, [scene, start, end, pinned]);

  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}
