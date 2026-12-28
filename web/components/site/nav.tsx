"use client";

import Link from "next/link";
import { useLenis } from "lenis/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Mark } from "./mark";
import { PAGES } from "./nav-pages";

/** Slides up while reading down and returns on the first scroll up. Never hides with focus inside or the menu open. */
export function SiteNav() {
  const path = usePathname();
  const lenis = useLenis();
  const [hidden, setHidden] = useState(false);
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const y = scrollY, delta = y - last;
      setSolid(y > 24);
      if (Math.abs(delta) < 6 && y > 80) return;
      setHidden(y > 80 && delta > 0 && !bar.current?.querySelector(":focus-visible"));
      last = y;
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const wide = matchMedia("(min-width: 960px)");
    const close = () => setOpen(false);
    lenis?.stop();
    root.style.overflow = "hidden";
    // The rest of the page is inert, so the menu and the bar are all that Tab can reach.
    const rest = [...bar.current!.parentElement!.children].filter((el) => el !== bar.current) as HTMLElement[];
    rest.forEach((el) => (el.inert = true));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        toggle.current?.focus();
      }
      if (e.key !== "Tab") return;
      const stops = [...bar.current!.querySelectorAll<HTMLElement>("a, button")].filter((el) => el.offsetParent);
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
      }
    };
    addEventListener("keydown", onKey);
    wide.addEventListener("change", close);
    return () => {
      lenis?.start();
      root.style.overflow = "";
      rest.forEach((el) => (el.inert = false));
      removeEventListener("keydown", onKey);
      wide.removeEventListener("change", close);
    };
  }, [open, lenis]);

  const link = (p: { href: string; name: string }) => (
    <Link key={p.href} href={p.href} aria-current={path === p.href ? "page" : undefined} onClick={() => setOpen(false)}>{p.name}</Link>
  );

  return (
    <header ref={bar} className="nav" data-hidden={hidden && !open} data-solid={solid && !open} data-open={open} onFocus={() => setHidden(false)}>
      <div className="nav-bar">
        <Link href="/welcome" className="nav-brand" aria-label="Sentinel-Guard, home" onClick={() => setOpen(false)}>
          <Mark className="nav-mark" />
          <span>Sentinel-Guard</span>
        </Link>
        <nav aria-label="Main" className="nav-links">{PAGES.map(link)}</nav>
        <div className="nav-end">
          <Link href="/login" className="nav-signin">Sign in</Link>
          <Link href="/signup" className="btn btn-solid nav-cta">Create account</Link>
          <button ref={toggle} type="button" className="nav-toggle" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </div>
      <nav id="site-menu" aria-label="Menu" className="menu" hidden={!open} data-lenis-prevent>
        <div className="menu-pages">{PAGES.map(link)}</div>
        <div className="menu-end">
          <Link href="/login" className="btn btn-line" onClick={() => setOpen(false)}>Sign in</Link>
          <Link href="/signup" className="btn btn-solid" onClick={() => setOpen(false)}>Create account</Link>
        </div>
      </nav>
    </header>
  );
}
