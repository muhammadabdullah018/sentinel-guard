"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Mark } from "./mark";

export const PAGES = [
  { href: "/how-it-works", name: "How it works" },
  { href: "/security", name: "Security" },
  { href: "/research", name: "Research" },
  { href: "/about", name: "About" },
] as const;

/** Slides away while reading down, comes back as soon as the reader scrolls up or reaches the top. */
export function SiteNav() {
  const path = usePathname();
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let last = scrollY, ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = scrollY, delta = y - last;
        if (y < 80) setHidden(false);
        else if (delta > 6) setHidden(true);
        else if (delta < -6) setHidden(false);
        last = y;
        ticking = false;
      });
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="site-nav" data-hidden={hidden && !open} data-open={open}>
      <Link href="/welcome" className="site-brand" aria-label="Sentinel-Guard, home">
        <Mark className="site-brand-mark" />
        <span>Sentinel-Guard</span>
      </Link>
      <nav aria-label="Main" className="site-links">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} aria-current={path === p.href ? "page" : undefined}>
            {p.name}
          </Link>
        ))}
      </nav>
      <div className="site-nav-end">
        <Link href="/login" className="site-signin">Sign in</Link>
        <Link href="/login" className="btn btn-ink btn-sm">Open the dashboard</Link>
        <button ref={toggle} type="button" className="site-menu-button" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <div id="site-menu" ref={menu} className="site-menu" hidden={!open}>
        {[{ href: "/welcome", name: "Home" }, ...PAGES, { href: "/login", name: "Sign in" }].map((p) => (
          <Link key={p.href} href={p.href} aria-current={path === p.href ? "page" : undefined}>
            {p.name}
          </Link>
        ))}
      </div>
    </header>
  );
}
