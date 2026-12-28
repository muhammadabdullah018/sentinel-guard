/**
 * Where the metal and the camera are at every moment of the story. The front face of the bar is always at z 0.
 * az, el, roll: camera angles in degrees. dist: how strong the perspective is (it does not change the size).
 * tx, ty, tz: the point looked at. size: screen heights per world unit at that point.
 * ax, ay: the place on the screen the picture hangs from (-1 to 1). ox, oy: distance from there, in screen heights.
 */
const HERO = {
  az: 48, el: 24, roll: -6, dist: 3.4, tx: 0, ty: 0, tz: 0, size: 0.62, ax: 1, ay: 1, ox: -0.61, oy: -0.5,
  len: 9, gap: 0, plug: 0, sheet: 0.62, paper: 0,
};
export type Pose = typeof HERO & { act: number };
type Key = [at: number, change: Partial<typeof HERO>];

// Each key keeps everything from the key before it and names only what changes.
const CHANGES: Key[] = [
  [0, {}],
  [0.7, { az: 38, el: 16, ox: 0.1, oy: 0.08 }],
  [1.3, {}],
  // The slot stands at two thirds of the width, open towards the reader.
  [2, { az: 36, el: 12, roll: 0, dist: 3.6, tx: -0.23, ty: -0.2, size: 0.66, ax: 0, ay: 0, ox: 0.26, oy: 0, len: 1.3 }],
  [2.14, { paper: 1 }],
  [2.95, { sheet: -0.5 }],
  [3.1, { gap: 0.55, len: 0.9, tx: 0, ty: 0, tz: -1, dist: 5, size: 0.4, az: 60, el: 18, ox: 0.33, oy: 0.02, sheet: -0.2 }],
  [3.95, { sheet: -1.9 }],
  [4.35, { gap: 0, tz: -0.45, size: 0.6, az: 44, sheet: -0.45 }],
  [4.5, { paper: 0 }],
  [5, { ax: 1, ay: 1, ox: 0, oy: -0.1, az: 40, len: 5, size: 0.7 }],
  [5.7, { oy: 0.3 }],
  [6, { ax: 0, ay: 0, tx: -0.23, ty: -0.2, tz: 0, ox: 0.065, oy: 0, az: 32, el: 10, len: 3, size: 0.62, dist: 3.6 }],
  [6.15, {}],
  [6.6, { plug: 1 }],
  [7, {}],
  [7.6, { ax: 1, ay: 1, tx: 0, ty: 0, ox: 0.1, oy: 0.1, len: 6, size: 0.8, plug: 0 }],
  [9, {}],
  // End-on early: the closing section is only on the screen for the first half of its chapter.
  [9.45, { ax: 0, ay: 0, ox: 0, oy: 0.12, az: 0, el: 0, dist: 12, size: 0.36, len: 0.6 }],
  [10, {}],
];
const KEYS = CHANGES.reduce<{ at: number; pose: typeof HERO }[]>((all, [at, change]) => [...all, { at, pose: { ...(all.at(-1)?.pose ?? HERO), ...change } }], []);

const ease = (t: number) => t * t * (3 - 2 * t);

export function poseAt(u: number): Pose {
  const i = Math.max(1, KEYS.findIndex((k) => k.at >= u));
  const { at: from, pose: a } = KEYS[i - 1], { at: to, pose: b } = KEYS[i];
  const t = ease(Math.min(1, Math.max(0, (u - from) / (to - from))));
  const pose = { act: Math.min(3, Math.max(0, ((u - 3.06) / 0.88) * 3)) } as Pose;
  for (const k of Object.keys(HERO) as (keyof typeof HERO)[]) pose[k] = a[k] + (b[k] - a[k]) * t;
  return pose;
}
