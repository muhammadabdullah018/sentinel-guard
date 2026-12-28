"use client";

import { useEffect, useRef } from "react";
import { MetalStill } from "./still";
import type { Pose } from "./poses";
import type { Metal } from "./scene";
import { link } from "./store";

const SETTLE = 9; // how fast the metal follows the scroll, per second

/** Weak graphics chips fill the screen slowly; "none" means the browser draws on the processor, where the still is better. */
function graphics(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|basic render/i.test(name)) return "none";
  return /intel|mali|adreno|powervr|videocore/i.test(name) ? "weak" : "strong";
}

// The same question as in home.css and story.tsx: without the pinned scenes the canvas would run under plain text.
const ROOM = "(min-width: 900px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)";
const able = () => navigator.hardwareConcurrency >= 4 && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/**
 * The metal behind the home story. Put it first inside the story element, which must be position: relative.
 * The still picture is part of the first screen. The canvas is made later, in an idle moment, and only where it can run well.
 */
export function MetalStage({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = host.current!;
    let metal: Metal | null = null, canvas: HTMLCanvasElement | null = null;
    let run = 0, live = false, seen = true, frame = 0, before = 0, ratio = 1;
    let poseAt: ((u: number, whole: boolean) => Pose) | null = null, now: Pose | null = null;
    let wantX = 0, wantY = 0, nudgeX = 0, nudgeY = 0, slow = 0, frames = 0, rest = 0, sharp = false;
    const undo: (() => void)[] = [];
    const listen = (target: EventTarget, type: string, heard: (e: never) => void) => {
      target.addEventListener(type, heard as EventListener, { passive: true });
      undo.push(() => target.removeEventListener(type, heard as EventListener));
    };

    const wake = () => { if (live && seen && !document.hidden && !frame) { before = 0; frame = requestAnimationFrame(tick); } };

    function tick(time: number) {
      frame = 0;
      if (!metal || !poseAt || !now) return;
      const ms = before ? time - before : 16;
      before = time;
      clearTimeout(rest);
      if (sharp) { sharp = false; fit(ratio); }
      const k = 1 - Math.exp((-Math.min(ms, 60) / 1000) * SETTLE), goal = poseAt(link.at(), link.whole());
      let far = 0;
      now.page = goal.page; // it moves with the page, so it may not lag behind it
      for (const key of Object.keys(goal) as (keyof Pose)[]) {
        const d = goal[key] - now[key], close = key === "az" || key === "el" ? 0.02 : 0.0004;
        if (Math.abs(d) < close) now[key] = goal[key]; else { now[key] += d * k; far = 1; }
      }
      const dx = wantX - nudgeX, dy = wantY - nudgeY;
      if (Math.abs(dx) + Math.abs(dy) > 0.02) { nudgeX += dx * k * 0.5; nudgeY += dy * k * 0.5; far = 1; }
      metal.pose(now, nudgeX, nudgeY);
      metal.draw();
      link.drew();
      // Slow frames: fewer pixels, decided once per half second of movement.
      if (ms > 8 && ms < 200) { slow += ms; frames++; }
      if (frames === 30) {
        if (slow / 30 > 20 && ratio > 0.7) { ratio = ratio > 1 ? 1 : 0.7; size(); }
        slow = frames = 0;
      }
      if (far) frame = requestAnimationFrame(tick);
      // A weak chip moves the metal with fewer pixels. As soon as it stands still, it is drawn once with all of them.
      else if (ratio < 1) rest = window.setTimeout(() => { if (metal && !frame) { sharp = true; fit(1); metal.draw(); } }, 160);
    }

    const fit = (r: number) => metal!.resize(canvas!.clientWidth, canvas!.clientHeight, Math.min(devicePixelRatio, r));

    function size() {
      if (!metal || !canvas) return;
      fit(ratio);
      if (now) { metal.pose(now, nudgeX, nudgeY); metal.draw(); link.drew(); }
    }

    function stop() {
      run++; // a start that is still waiting sees that it is out of date
      live = false;
      cancelAnimationFrame(frame);
      clearTimeout(rest);
      frame = 0;
      link.scene(null);
      undo.splice(0).forEach((end) => end());
      metal?.dispose();
      canvas?.remove();
      metal = canvas = null;
      delete box.dataset.live;
    }

    async function start() {
      const mine = ++run;
      const test = document.createElement("canvas").getContext("webgl2");
      const power = test && graphics(test);
      test?.getExtension("WEBGL_lose_context")?.loseContext();
      if (!power || power === "none") return;
      const [three, poses] = await Promise.all([import("./scene"), import("./poses")]);
      if (mine !== run) return;
      canvas = document.createElement("canvas");
      canvas.className = "metal-canvas";
      box.append(canvas);
      const made = await three.createMetal(canvas, document.querySelector<HTMLElement>(".paper")!);
      if (mine !== run) return made.dispose();
      metal = made;
      poseAt = poses.poseAt;
      ratio = power === "weak" ? 1 : 1.5;
      const lost = canvas;
      lost.addEventListener("webglcontextlost", () => { if (canvas === lost) stop(); }); // the still takes over again
      await metal.ready();
      if (mine !== run || !metal || !canvas) return;
      now = poseAt(link.at(), link.whole());
      size();
      live = true;
      box.dataset.live = scrollY > 40 ? "cut" : "";
      link.scene({
        wake,
        slice(i) {
          const p = metal?.slice(i), r = canvas?.getBoundingClientRect();
          return p && r ? { x: p.x + r.left, y: p.y + r.top } : null;
        },
      });
      const watch = new ResizeObserver(size);
      watch.observe(canvas);
      const view = new IntersectionObserver(([e]) => {
        if (e.isIntersecting && !seen && poseAt) now = poseAt(link.at(), link.whole()); // do not replay what was scrolled past
        seen = e.isIntersecting;
        wake();
      });
      view.observe(canvas);
      undo.push(() => { watch.disconnect(); view.disconnect(); });
      listen(document, "visibilitychange", wake);
      if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
        listen(window, "pointermove", (e: PointerEvent) => { wantX = (e.clientX / innerWidth - 0.5) * -3; wantY = (e.clientY / innerHeight - 0.5) * 2; wake(); });
      }
      wake();
    }

    if (!able()) return;
    const room = matchMedia(ROOM);
    const begin = () => { if (room.matches) start().catch(stop); };
    const change = () => { stop(); begin(); };
    // Not before the opening has left: building the scene would make its drawing stutter.
    const late = "requestIdleCallback" in window;
    let idle = 0;
    const wait = () => {
      if (document.querySelector(".opening")) idle = window.setTimeout(wait, 100);
      else { idle = 0; if (late) idleRun = requestIdleCallback(begin, { timeout: 1500 }); else idle = window.setTimeout(begin, 200); }
    };
    let idleRun = 0;
    wait();
    room.addEventListener("change", change);

    return () => {
      clearTimeout(idle);
      if (late) cancelIdleCallback(idleRun);
      room.removeEventListener("change", change);
      stop();
    };
  }, []);

  return (
    <div ref={host} className={className ? `metal-stage ${className}` : "metal-stage"} aria-hidden="true">
      <MetalStill view="hero" priority />
    </div>
  );
}
