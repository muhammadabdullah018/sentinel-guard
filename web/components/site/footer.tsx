import Link from "next/link";
import { Mark } from "./mark";
import { PAGES } from "./nav-pages";

const COLUMNS = [
  { title: "Site", links: PAGES },
  { title: "Product", links: [{ href: "/login", name: "Sign in" }, { href: "/signup", name: "Create account" }] },
  { title: "Legal", links: [{ href: "/privacy", name: "Privacy" }, { href: "/terms", name: "Terms" }] },
];

export function SiteFooter() {
  return (
    <footer className="foot">
      <div className="site-wrap foot-top">
        <div className="foot-about">
          <p className="foot-lead">A final-year project at Air University, Islamabad.</p>
          <p>Built by Muhammad Abdullah Mushtaq and Hammas Javed, BS Artificial Intelligence. Supervised by Ms. Umme Sadima.</p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title} className="foot-col">
            <h2>{c.title}</h2>
            <ul>{c.links.map((l) => <li key={l.href}><Link href={l.href}>{l.name}</Link></li>)}</ul>
          </nav>
        ))}
      </div>
      <p className="site-wrap foot-word" aria-hidden="true"><Mark className="foot-mark" />Sentinel-Guard</p>
    </footer>
  );
}
