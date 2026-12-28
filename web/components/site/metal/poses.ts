/**
 * Where the metal and the camera are at every moment of the story. The front face of the bar is always at z 0.
 * az, el, roll: camera angles in degrees. dist: how strong the perspective is (it does not change the size).
 * tx, ty, tz: the point looked at. size: screen heights per world unit at that point.
 * ax, ay: the place on the screen the picture hangs from (-1 to 1). ox, oy: distance from there, in screen heights.
 * page: how far the metal has gone up with the page, in screens, so that a section never cuts it.
 * sheet: how far the letter is through the slot. loose: 1 while it still lies where the page let go of it.
 */
const HERO = {
  az: 48, el: 24, roll: -6, dist: 3.4, tx: 0, ty: 0, tz: 0, size: 0.62, ax: 1, ay: 1, ox: -0.61, oy: -0.5, page: 0,
  len: 9, gap: 0, sheet: 0.62, loose: 1, paper: 0,
};
export type Pose = typeof HERO & { act: number; plug: number };
type Key = [at: number, change: Partial<typeof HERO>];

// Each key keeps everything from the key before it and names only what changes.
const CHANGES: Key[] = [
  [0, {}],
  // Over the letter: the long under edge crosses the top of the screen, clear of it.
  [0.75, { az: 70, el: -14, ox: -0.95, oy: 0.15, size: 0.6 }],
  [1.8, {}],
  // The slot stands at two thirds of the width, open towards the reader.
  [2.1, { az: 36, el: 12, roll: 0, dist: 3.6, tx: -0.23, ty: -0.2, size: 0.66, ax: 0, ay: 0, ox: 0.26, oy: 0, len: 1.3 }],
  // The letter is taken over in one step, and goes to the mouth of the slot before the words of this scene are read.
  [2.101, { paper: 1 }],
  [2.2, {}],
  [2.42, { loose: 0, sheet: 0.24 }],
  [2.95, { sheet: -0.5 }],
  [3.1, { gap: 0.55, len: 0.9, tx: 0, ty: 0, tz: -1, dist: 5, size: 0.4, az: 60, el: 18, ox: 0.33, oy: 0.02, sheet: -0.2 }],
  [3.82, { sheet: -1.9 }],
  // The scores have joined, so the slices do too, before the answer comes.
  [4.1, { gap: 0, tz: -0.45, size: 0.6, az: 44, sheet: -0.45, paper: 0 }],
  // Closed again, it lies along the lower edge and carries the answer.
  [4.3, { ay: -1, ox: 0.36, oy: -0.14, az: 60, el: 13, len: 4 }],
  [4.6, { ox: -0.12, oy: -0.1, az: 68, el: 13, len: 9, size: 0.66 }],
  [5, {}],
  // Beside the promise, moving with its section.
  [5.9, { ax: 0.46, ay: 0.16, tx: -0.07, ty: 0, tz: 0, ox: 0, oy: 0, page: -0.7, az: 34, el: 10, len: 3, size: 0.5, dist: 3.6 }],
  [7.6, { page: 1, az: 22 }],
  [8.2, {}],
  // The end: it rises with the last section, turns there and is the logo.
  [8.9, { ax: 0.46, ay: 0, page: -1.04, az: 40, el: 14, size: 0.4, len: 2.4 }],
  [9.514, { page: 0, az: 26, el: 9 }],
  [9.72, { az: 0, el: 0, dist: 12, size: 0.42, len: 0.6 }],
  [10, {}], // the canvas leaves together with the last section
];
const KEYS = CHANGES.reduce<{ at: number; pose: typeof HERO }[]>((all, [at, change]) => [...all, { at, pose: { ...(all.at(-1)?.pose ?? HERO), ...change } }], []);

const ease = (t: number) => t * t * (3 - 2 * t);

/** `whole` is false while a check is switched off: then the slot is shut, but only in the chapter that says so. */
export function poseAt(u: number, whole = true): Pose {
  const i = Math.max(1, KEYS.findIndex((k) => k.at >= u));
  const { at: from, pose: a } = KEYS[i - 1], { at: to, pose: b } = KEYS[i];
  const part = Math.min(1, Math.max(0, (u - from) / (to - from))), t = ease(part);
  const pose = { act: Math.min(3, Math.max(0, ((u - 3.06) / 0.88) * 3)) } as Pose;
  for (const k of Object.keys(HERO) as (keyof typeof HERO)[]) pose[k] = a[k] + (b[k] - a[k]) * (k === "page" ? part : t);
  pose.plug = !whole && u > 5.6 && u < 7 ? 1 : 0;
  return pose;
}
