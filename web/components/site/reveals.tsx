"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Parts of each section rise in once as they enter, 70 ms apart. The hidden start state only applies
 * once this has run (html[data-motion]), so the page is complete without JavaScript.
 */
export function Reveals() {
  const path = usePathname();
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const items = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
    const order = new Map<Element, number>();
    items.forEach((el) => {
      const parent = el.parentElement!;
      const n = order.get(parent) ?? 0;
      el.style.setProperty("--i", String(Math.min(n, 6)));
      order.set(parent, n + 1);
    });
    const seen = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.setAttribute("data-in", "");
          seen.unobserve(e.target);
        }),
      { rootMargin: "0px 0px 6% 0px" },
    );
    // Whatever is already on screen shows at once; only what is below the fold waits.
    items.forEach((el) => (el.getBoundingClientRect().top < innerHeight ? el.setAttribute("data-in", "") : seen.observe(el)));
    root.classList.add("js");
    return () => seen.disconnect();
  }, [path]);
  return null;
}
