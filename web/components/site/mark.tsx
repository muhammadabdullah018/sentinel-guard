/**
 * The Sentinel-Guard mark: a gate seen head-on. One solid block with a single narrow, slanted way
 * through it, which is what the product is: one checked way in. Drawn after the reference the team
 * chose (a block with one large rounded corner and a slanted cut), mirrored, with a steeper cut and
 * rounded inner corners so it reads as its own mark.
 */
export const MARK_PATH =
  "M8 0H74A46 46 0 0 1 120 46V92A8 8 0 0 1 112 100H57.5L41.2 43.3A5 5 0 0 0 36.4 39.6H30A5 5 0 0 0 25 44.6V92A8 8 0 0 1 17 100H8A8 8 0 0 1 0 92V8A8 8 0 0 1 8 0Z";

/** The mark as SVG text, for the glass reveal (it reads the shape only). */
export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100"><path fill="#ffffff" d="${MARK_PATH}"/></svg>`;

export function Mark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 120 100" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <path fill="currentColor" d={MARK_PATH} />
    </svg>
  );
}
