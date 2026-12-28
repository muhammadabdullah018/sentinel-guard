"use client";
import { ReactLenis, useLenis } from "lenis/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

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

function JumpToTop() {
  const path = usePathname();
  const lenis = useLenis();
  useEffect(() => {
    if (!location.hash) lenis?.scrollTo(0, { immediate: true, force: true });
  }, [path, lenis]);
  return null;
}
