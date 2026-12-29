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
  { name: "Check", screens: [
    { href: "/", name: "Threat Scan", icon: icon("M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M16.5 16.500l-2.300-2.300") },
    { href: "/mail", name: "Mail Guard", icon: icon("M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM22 7.500l-9 5.700a2 2 0 0 1-2 0L2 7.500") },
  ] },
  { name: "Watch", screens: [
    { href: "/live", name: "Live Dashboard", icon: icon("M2 12h4l3-8 5 16 3-8h5") },
    { href: "/log", name: "Audit Log", icon: icon("M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01") },
  ] },
  { name: "Understand", screens: [
    { href: "/lab", name: "Model Lab", icon: icon("M10 3v6.500L4.700 19a1.400 1.400 0 0 0 1.250 2h12.100a1.400 1.400 0 0 0 1.250-2L14 9.500V3M8 3h8M7.500 15h9") },
    { href: "/reports", name: "Reports", icon: icon("M4 3v16a2 2 0 0 0 2 2h15M9 17v-5M14 17V7M19 17v-8") },
  ] },
  { name: "Set up", screens: [
    { href: "/config", name: "System Config", icon: icon("M21 5h-7M10 5H3M21 12h-9M8 12H3M21 19h-5M12 19H3M14 3v4M8 10v4M16 17v4") },
  ] },
];

const SIDE = "nav group relative min-h-11 w-full items-center gap-3 rounded-control px-3.5 text-small text-ink-2 transition-colors duration-hover hover:text-ink";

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
  const words = folded ? "sr-only" : "sr-only lg:not-sr-only";
  const tip = `pointer-events-none absolute left-full z-50 ms-3 whitespace-nowrap rounded-control bg-ink px-2.5 py-1.5 text-caption font-bold text-sheet opacity-0 -translate-x-1 transition duration-hover ease-out group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 ${folded ? "" : "lg:hidden"}`;
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="button button-primary fixed left-4 top-4 z-50 -translate-y-24 focus:translate-y-0">Skip to the page</a>
      <aside className={`sticky top-0 z-30 flex h-dvh w-[72px] shrink-0 flex-col px-3 py-5 transition-[width] duration-panel ease-out ${folded ? "" : "lg:w-[232px]"}`}>
        <Link href="/" className="nav flex min-h-11 items-center gap-3 px-2.5 font-display text-body font-bold" style={{ fontStretch: "110%" }} aria-label="Sentinel-Guard, Threat Scan">
          <Mark className="nav-icon h-6 w-7 shrink-0" />
          <span className={`whitespace-nowrap ${words}`}>Sentinel-Guard</span>
        </Link>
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
        <div className="mt-auto flex flex-col gap-0.5">
          <button type="button" onClick={fold} aria-expanded={!folded} className={`${SIDE} hidden lg:flex`}>
            <span className="nav-icon">{icon("M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 3v18" + (folded ? "M13.500 9.500L16 12l-2.500 2.500" : "M16 9.500L13.500 12l2.500 2.500"))}</span>
            <span className={`whitespace-nowrap ${words}`}>{folded ? "Open the sidebar" : "Fold the sidebar"}</span>
            <span aria-hidden="true" className={tip}>Open the sidebar</span>
          </button>
          <form action={signOut}>
            <button className={`${SIDE} flex`}>
              <span className="nav-icon">{icon("M10 4H5v16h5M14 8l4 4-4 4M18 12H9")}</span>
              <span className={`whitespace-nowrap ${words}`}>Sign out</span>
              <span aria-hidden="true" className={tip}>Sign out</span>
            </button>
          </form>
        </div>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">{children}</main>
    </div>
  );
}
