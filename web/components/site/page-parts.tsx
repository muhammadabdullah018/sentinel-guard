/** The two shapes every inner page is made of: a large head, then titled sections on a split grid. */

export function PageHead({ title, lede, meta }: { title: string; lede: React.ReactNode; meta?: string }) {
  return (
    <header className="page-head">
      <h1 className="page-title" data-reveal>{title}</h1>
      <p className="page-lede" data-reveal>{lede}</p>
      {meta && <p className="page-meta" data-reveal>{meta}</p>}
    </header>
  );
}

export function Section({ title, children, wide = false }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={wide ? "page-section page-section-wide" : "page-section"}>
      <h2 data-reveal>{title}</h2>
      <div className="page-body" data-reveal>{children}</div>
    </section>
  );
}
