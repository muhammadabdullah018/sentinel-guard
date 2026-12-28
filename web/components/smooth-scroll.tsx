"use client";
import { ReactLenis, useLenis } from "lenis/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** One Lenis for the whole window. It sits beside the page, so turning it off never remounts the page. */
export function SmoothScroll() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setOn(!reduce.matches);
    update();
    reduce.addEventListener("change", update);
    return () => reduce.removeEventListener("change", update);
  }, []);
  return on ? <><ReactLenis root options={{ autoRaf: true, lerp: 0.1, wheelMultiplier: 0.9, syncTouch: false }} /><JumpToTop /></> : null;
}

/** A new page starts at its top. The first page keeps the reader's place, and so do back and forward. */
function JumpToTop() {
  const path = usePathname();
  const lenis = useLenis();
  const last = useRef(path);
  const back = useRef(false);
  useEffect(() => {
    const onPop = () => { back.current = location.pathname !== last.current; };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (last.current === path || !lenis) return;
    last.current = path;
    if (!back.current && !location.hash) lenis.scrollTo(0, { immediate: true, force: true });
    back.current = false;
  }, [path, lenis]);
  return null;
}
