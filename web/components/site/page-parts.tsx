import Link from "next/link";
import { PageMotion } from "./pages/page-motion";

/** The order in which a reader can go through the whole site. */
const PATH = [
  { href: "/welcome", name: "Home", about: "The short version, as a story." },
  { href: "/how-it-works", name: "How it works", about: "The path of one message, step by step." },
  { href: "/product", name: "Product", about: "The dashboard, the Chrome extension and the API." },
  { href: "/security", name: "Security", about: "What happens to hostile input, and what is not covered." },
  { href: "/research", name: "Research", about: "Every result, with the ones that missed." },
  { href: "/about", name: "About", about: "Who made this, and why." },
  { href: "/privacy", name: "Privacy", about: "What is kept, where and for how long." },
  { href: "/terms", name: "Terms", about: "What you agree to when you use it." },
] as const;
type Href = (typeof PATH)[number]["href"];

/** One inner page: its content, the way on to the next page, and the shared motion. */
export function Page({ href, className, children }: { href: Exclude<Href, "/welcome">; className: string; children: React.ReactNode }) {
  const at = PATH.findIndex((p) => p.href === href);
  const previous = PATH[at - 1];
  const next = PATH[(at + 1) % PATH.length];
  return (
    <div className={`pg ${className}`}>
      {children}
      <nav aria-label="Next and previous page" className="pg-path">
        <Link href={previous.href} className="pg-path-back"><span className="visually-hidden">Previous page: </span><Arrow back />{previous.name}</Link>
        <Link href={next.href} className="pg-path-next">
          <span className="visually-hidden">Next page: </span>
          <span className="pg-path-name">{next.name}<Arrow /></span>
          <span className="pg-path-about">{next.about}</span>
        </Link>
      </nav>
      <PageMotion />
    </div>
  );
}

export function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg className={back ? "pg-arrow pg-arrow-back" : "pg-arrow"} viewBox="0 0 32 16" aria-hidden="true">
      <path d={back ? "M31 8H2M9 1 2 8l7 7" : "M1 8h29M23 1l7 7-7 7"} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A heading that says it in black and explains it in grey. */
export function Title({ children, grey, id, as: Tag = "h2" }: { children: React.ReactNode; grey?: React.ReactNode; id?: string; as?: "h1" | "h2" }) {
  return (
    <Tag id={id} className={Tag === "h1" ? "title-hero" : "title"} data-rise={Tag === "h2" ? "" : undefined}>
      {children}{grey && <> <span>{grey}</span></>}
    </Tag>
  );
}

/** A table that stays readable on a phone: below 640px each row becomes a small list with its own labels. */
export function Table({ caption, head, rows, strong }: { caption: string; head: string[]; rows: React.ReactNode[][]; strong?: number }) {
  return (
    <table className="pg-table" data-rise="">
      <caption className="visually-hidden">{caption}</caption>
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} data-strong={i === strong ? "" : undefined}>
            {row.map((cell, k) => (k === 0 ? <th key={k} scope="row">{cell}</th> : <td key={k} data-label={head[k]}>{cell}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A long document with its contents beside it. */
export function Document({ sections, intro }: { sections: { id: string; title: string; body: React.ReactNode }[]; intro?: React.ReactNode }) {
  return (
    <div className="pg-doc site-wrap">
      <nav aria-label="On this page" className="pg-doc-toc">
        <ol>{sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
      </nav>
      <div className="pg-doc-body">
        {intro}
        {sections.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`}>
            <h2 id={`${s.id}-title`}>{s.title}</h2>
            {s.body}
          </section>
        ))}
      </div>
    </div>
  );
}
