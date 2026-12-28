"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** A slanted sheet of metal crosses the new page once. The page is already there and usable under it. */
export function PageWipe() {
  const path = usePathname();
  const last = useRef(path);
  const slab = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    slab.current?.animate(
      [{ transform: "translateX(-20%) skewX(-16deg)", visibility: "visible" }, { transform: "translateX(125%) skewX(-16deg)", visibility: "visible" }],
      { duration: 380, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
    );
  }, [path]);
  return <div ref={slab} className="page-wipe" aria-hidden="true" />;
}
