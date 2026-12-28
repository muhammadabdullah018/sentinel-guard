/** The one value the home story gives to the metal scene. Safe to call before the scene is loaded, or if it never loads. */

export const CHAPTERS = ["hero", "message", "slot", "checks", "verdict", "languages", "broken", "results", "ways", "close"] as const;
export type Chapter = (typeof CHAPTERS)[number];
export type Point = { x: number; y: number };

type Scene = { wake: () => void; slice: (index: number) => Point | null };

let at = 0; // chapter number plus its own progress: 3.5 is half way through the checks
let whole = true; // every check of the switches in "If a check breaks" is on
let scene: Scene | null = null;
const drawn = new Set<() => void>();
const clamp = (v: number, top: number) => (v > 0 ? Math.min(v, top) : 0); // NaN becomes 0

function move(next: number) {
  if (next === at) return;
  at = next;
  scene?.wake();
}

export const metalStage = {
  /** 0 to 1 over the whole story, every chapter equally long. */
  set: (progress: number) => move(clamp(progress, 1) * CHAPTERS.length),
  /** 0 to 1 inside one chapter. The end of a chapter is the start of the next. */
  to: (chapter: Chapter, t: number) => move(CHAPTERS.indexOf(chapter) + clamp(t, 1)),
  /** The switches tell the metal whether every check is on. With one off, the slot closes. */
  whole(all: boolean) {
    whole = all;
    scene?.wake();
  },
  /** Runs after every drawn frame, so a thread can follow slicePoint while the metal settles. Returns the way to stop. */
  onDraw(run: () => void) {
    drawn.add(run);
    return () => { drawn.delete(run); };
  },
};

/** Where slice 0, 1 or 2 is now, in viewport pixels. Null while there is no running scene (phones, reduced motion). */
export const slicePoint = (index: number): Point | null => scene?.slice(index) ?? null;

/** For stage.tsx only. */
export const link = {
  at: () => at,
  whole: () => whole,
  scene: (next: Scene | null) => { scene = next; },
  drew: () => drawn.forEach((run) => run()),
};
