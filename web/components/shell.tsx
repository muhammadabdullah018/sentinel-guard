"use client";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { signOut } from "@/app/login/actions";
import { Mark } from "./site/mark";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const GROUPS = [
  { name: "Watch", screens: [
    { href: "/", name: "Overview", icon: icon("M4 4h6v7H4zM14 4h6v4h-6zM14 12h6v8h-6zM4 15h6v5H4z") },
    { href: "/live", name: "Live Dashboard", icon: icon("M2 12h4l3-8 5 16 3-8h5") },
    { href: "/log", name: "Audit Log", icon: icon("M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01") },
  ] },
  { name: "Protect", screens: [
    { href: "/mail", name: "Mail Guard", icon: icon("M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM22 7.500l-9 5.700a2 2 0 0 1-2 0L2 7.500") },
  ] },
  { name: "Understand", screens: [
    { href: "/lab", name: "Model Lab", icon: icon("M10 3v6.500L4.700 19a1.400 1.400 0 0 0 1.250 2h12.100a1.400 1.400 0 0 0 1.250-2L14 9.500V3M8 3h8M7.500 15h9") },
    { href: "/reports", name: "Reports", icon: icon("M4 3v16a2 2 0 0 0 2 2h15M9 17v-5M14 17V7M19 17v-8") },
  ] },
  { name: "Set up", screens: [
    { href: "/config", name: "System Config", icon: icon("M21 5h-7M10 5H3M21 12h-9M8 12H3M21 19h-5M12 19H3M14 3v4M8 10v4M16 17v4") },
  ] },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const still = useReducedMotion();
  // Folded or not is remembered on this computer. Narrow windows always show the rail.
  const [folded, setFolded] = useState(false);
  useEffect(() => { try { setFolded(localStorage.getItem("sidebar") === "folded"); } catch { /* storage is blocked: it starts open */ } }, []);
  function fold() {
    setFolded(!folded);
    try { localStorage.setItem("sidebar", folded ? "open" : "folded"); } catch { /* not remembered then */ }
  }
  const words = folded ? "sr-only" : "sr-only lg:not-sr-only lg:!whitespace-nowrap";
  const tip = `pointer-events-none absolute left-full z-50 ms-3 whitespace-nowrap rounded-control bg-ink px-2.5 py-1.5 text-caption font-bold text-sheet opacity-0 -translate-x-1 transition duration-hover ease-out group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 ${folded ? "" : "lg:hidden"}`;
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="button button-primary fixed left-4 top-4 z-50 -translate-y-24 focus:translate-y-0">Skip to the page</a>
      <aside data-world="night" className={`sticky top-0 z-30 flex h-dvh w-[72px] shrink-0 flex-col bg-ground px-3 py-5 text-ink transition-[width] duration-panel ease-out ${folded ? "" : "lg:w-[232px]"}`}>
        <div className={`flex items-center gap-1 ${folded ? "flex-col" : "flex-col lg:flex-row lg:justify-between"}`}>
          <Link href="/" className="nav flex min-h-11 items-center gap-2.5 ps-2.5 font-display text-[0.9375rem] font-bold" style={{ fontStretch: "106%" }} aria-label="Sentinel-Guard, Overview">
            <Mark className="nav-icon h-6 w-7 shrink-0" />
            <span className={`whitespace-nowrap ${words}`}>Sentinel-Guard</span>
          </Link>
          <button type="button" onClick={fold} aria-expanded={!folded} aria-label={folded ? "Open the sidebar" : "Close the sidebar"}
            className="nav group relative hidden h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition-colors duration-hover hover:bg-sheet hover:text-ink lg:grid">
            <span className="nav-icon">{icon("M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9.500 4v16")}</span>
            <span aria-hidden="true" className={tip}>Open the sidebar</span>
          </button>
        </div>
        <nav aria-label="Screens" className="mt-6">
          {GROUPS.map((group) => (
            <div key={group.name} className="mb-4">
              <p className={`mb-1 px-3 text-caption text-ink-2 ${folded ? "hidden" : "hidden lg:block"}`}>{group.name}</p>
              <ul className="flex flex-col gap-0.5">
                {group.screens.map((s) => {
                  const here = path === s.href;
                  return (
                    <li key={s.href}>
                      <Link href={s.href} aria-current={here ? "page" : undefined}
                        className={`nav group relative flex min-h-11 items-center gap-3 rounded-control px-3.5 text-small transition-colors duration-hover hover:text-ink lg:min-h-10 ${here ? "font-bold text-ink" : "text-ink-2"}`}>
                        {here && <motion.span layoutId={still ? undefined : "screen"} transition={{ type: "spring", stiffness: 520, damping: 42 }} className="absolute inset-0 rounded-control bg-sheet" />}
                        <span className={`nav-icon relative ${here ? "text-accent" : ""}`}>{s.icon}</span>
                        <span className="relative"><span className={`whitespace-nowrap ${words}`}>{s.name}</span></span>
                        <span aria-hidden="true" className={tip}>{s.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <form action={signOut} className="mt-auto">
          <button className="group relative flex min-h-11 w-full items-center gap-3 rounded-control bg-malicious-tint px-3.5 text-small font-bold text-malicious transition-colors duration-hover hover:bg-malicious hover:text-ground">
            <span>{icon("M10 4H5v16h5M14 8l4 4-4 4M18 12H9")}</span>
            <span className={`whitespace-nowrap ${words}`}>Sign out</span>
            <span aria-hidden="true" className={tip}>Sign out</span>
          </button>
        </form>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">{children}</main>
    </div>
  );
}
