import Link from "next/link";
import { Mark } from "./mark";

const COLUMNS = [
  { title: "Product", links: [{ href: "/how-it-works", name: "How it works" }, { href: "/security", name: "Security" }, { href: "/research", name: "Research" }] },
  { title: "Project", links: [{ href: "/about", name: "About the team" }, { href: "/login", name: "Dashboard" }] },
  { title: "Legal", links: [{ href: "/privacy", name: "Privacy" }, { href: "/terms", name: "Terms" }] },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-top">
        <div className="site-footer-brand">
          <Mark className="site-footer-mark" />
          <p>Phishing checks for messages and links, in four languages, with models trained from scratch.</p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title} className="site-footer-col">
            <h2>{c.title}</h2>
            {c.links.map((l) => (
              <Link key={l.href + l.name} href={l.href}>{l.name}</Link>
            ))}
          </nav>
        ))}
      </div>
      <p className="site-footer-word" aria-hidden="true">sentinel-guard</p>
      <p className="site-footer-line">A final-year project of BS Artificial Intelligence, Air University, Islamabad, 2026.</p>
    </footer>
  );
}
