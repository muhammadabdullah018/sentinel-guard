"use client";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/login/actions";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const SCREENS = [
  { href: "/", name: "Threat Scan", icon: icon("M4 5h11M4 10h7M4 15h5M15 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8M18 19l3 3") },
  { href: "/live", name: "Live Dashboard", icon: icon("M3 12h4l3-7 4 14 3-7h4") },
  { href: "/mail", name: "Mail Guard", icon: icon("M3 6h18v13H3zM3 7l9 7 9-7") },
  { href: "/log", name: "Audit Log", icon: icon("M5 4h14v16H5zM9 8h6M9 12h6M9 16h3") },
  { href: "/reports", name: "Reports", icon: icon("M6 3h9l4 4v14H6zM14 3v5h5M9 17v-3M12 17v-6M15 17v-4") },
  { href: "/config", name: "System Config", icon: icon("M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4") },
  { href: "/lab", name: "Model Lab", icon: icon("M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8") },
];

/** The card under the pointer learns where the pointer is. CSS draws the light (.card in globals.css). */
function light(event: React.PointerEvent) {
  const card = (event.target as Element).closest<HTMLElement>(".card");
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--x", `${event.clientX - box.left}px`);
  card.style.setProperty("--y", `${event.clientY - box.top}px`);
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const still = useReducedMotion();
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="button button-primary fixed left-4 top-4 z-50 -translate-y-24 focus:translate-y-0">Skip to the page</a>
      <aside data-world="night" className="sticky top-0 flex h-dvh w-[72px] shrink-0 flex-col gap-8 bg-ground px-3 py-6 text-ink lg:w-[248px] lg:px-4">
        <Link href="/" className="flex min-h-11 items-center gap-3 px-2 font-display text-body font-bold" style={{ fontStretch: "115%" }} aria-label="Sentinel-Guard, Threat Scan">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" className="shrink-0 text-accent">
            <path d="M4 6h15l9 10-9 10H4z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
            <circle cx="19" cy="16" r="2.6" fill="currentColor" />
          </svg>
          <span className="hidden whitespace-nowrap lg:inline">Sentinel-Guard</span>
        </Link>
        <nav aria-label="Screens">
          <ul className="flex flex-col gap-1">
            {SCREENS.map((s) => {
              const here = path === s.href;
              return (
                <li key={s.href}>
                  <Link href={s.href} aria-current={here ? "page" : undefined} title={s.name}
                    className={`relative flex min-h-12 items-center gap-3 rounded-control px-3 text-small transition-colors duration-hover hover:text-ink ${here ? "font-bold text-ink" : "text-ink-2 hover:bg-sheet/60"}`}>
                    {here && <motion.span layoutId={still ? undefined : "screen"} transition={{ type: "spring", stiffness: 520, damping: 42 }} className="absolute inset-0 rounded-control bg-sheet" />}
                    <span className={`nav-icon relative ${here ? "text-accent" : ""}`}>{s.icon}</span>
                    <span className="relative"><span className="sr-only lg:not-sr-only">{s.name}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <form action={signOut} className="mt-auto">
          <button className="flex min-h-12 w-full items-center gap-3 rounded-control px-3 text-small text-ink-2 transition-colors duration-hover hover:text-ink" title="Sign out">
            {icon("M10 4H5v16h5M14 8l4 4-4 4M18 12H9")}
            <span className="sr-only lg:not-sr-only">Sign out</span>
          </button>
        </form>
      </aside>
      <main id="main" tabIndex={-1} onPointerMove={light} className="min-w-0 flex-1 outline-none">{children}</main>
    </div>
  );
}
