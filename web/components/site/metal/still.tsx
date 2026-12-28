import "../../../app/(site)/metal.css";

/** Pictures of the real scene, made by rendering it once. Sizes are the real pixels of the files. */
const VIEWS = {
  hero: [2400, 1200], slot: [1600, 1200], slices: [1800, 1200], edge: [1600, 1000],
  end: [1200, 1000], corner: [1200, 1200], face: [1600, 1000],
} as const;
export type StillView = keyof typeof VIEWS;

export function MetalStill({ view, className, priority, sizes }: { view: StillView; className?: string; priority?: boolean; sizes?: string }) {
  const [width, height] = VIEWS[view];
  return (
    <picture className={className ? `metal-still ${className}` : "metal-still"} data-view={view}>
      {view === "hero" && <source media="(max-width: 699px)" srcSet="/metal/hero-tall.webp" width={900} height={1000} />}
      <img
        src={`/metal/${view}.webp`} width={width} height={height} sizes={sizes} alt="" decoding="async"
        loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined}
      />
    </picture>
  );
}
