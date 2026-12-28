"use client";

import { useLenis } from "lenis/react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ScrollTrigger } from "./gsap";

/** Keeps GSAP's scroll scenes in step with Lenis, and measures them again after a page change and once the fonts are in. */
export function ScrollSync() {
  const path = usePathname();
  useLenis(() => ScrollTrigger.update());
  useEffect(() => {
    const id = requestAnimationFrame(() => ScrollTrigger.refresh());
    document.fonts.ready.then(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [path]);
  return null;
}
