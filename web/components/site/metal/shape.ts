import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from "three";

type P = { x: number; y: number };
type Seg = { a: P; b: P; r: number; convex: boolean };

/** Reads the few path commands the mark uses. 100 path units are 1 world unit, the middle of the 120 x 100 mark is 0,0, y points up. */
function segments(path: string, fillet: number): Seg[] {
  const out: Seg[] = [];
  let at: P = { x: 0, y: 0 }, start = at;
  const put = (x: number, y: number) => ({ x: (x - 60) / 100, y: (50 - y) / 100 });
  const go = (b: P, r = 0, convex = true) => { if (Math.hypot(b.x - at.x, b.y - at.y) > 1e-6) out.push({ a: at, b, r, convex }); at = b; };
  for (const [, cmd, rest] of path.matchAll(/([MHVLAZ])([^MHVLAZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (cmd === "M") start = at = put(n[0], n[1]);
    else if (cmd === "H") go({ x: put(n[0], 0).x, y: at.y });
    else if (cmd === "V") go({ x: at.x, y: put(0, n[0]).y });
    else if (cmd === "L") go(put(n[0], n[1]));
    else if (cmd === "A") go(put(n[5], n[6]), n[0] / 100, n[4] === 1);
    else go(start);
  }
  // Cut metal has no knife edges: where two straight lines meet, round the corner a little.
  return out.flatMap((s, i) => {
    const next = out[(i + 1) % out.length], prev = out[(i + out.length - 1) % out.length];
    const along = (p: Seg) => { const d = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y); return { x: (p.b.x - p.a.x) / d, y: (p.b.y - p.a.y) / d }; };
    const cut = (p: Seg, q: Seg) => { const u = along(p), v = along(q); return fillet * Math.tan(Math.acos(u.x * v.x + u.y * v.y) / 2); };
    if (s.r) return [s];
    const u = along(s), trimmed = { ...s };
    if (!prev.r) { const c = cut(prev, s); trimmed.a = { x: s.a.x + u.x * c, y: s.a.y + u.y * c }; }
    if (next.r) return [trimmed];
    const c = cut(s, next), v = along(next);
    trimmed.b = { x: s.b.x - u.x * c, y: s.b.y - u.y * c };
    return [trimmed, { a: trimmed.b, b: { x: s.b.x + v.x * c, y: s.b.y + v.y * c }, r: fillet, convex: true }];
  });
}

type Ring = P & { nx: number; ny: number; run: number; edge: number; w: number; slot: number };

function outline(path: string, fillet: number): Ring[] {
  const ring: Ring[] = [];
  let run = 0;
  const add = (x: number, y: number, nx: number, ny: number, edge = 0, w = 0) => {
    const last = ring.at(-1);
    if (last) run += Math.hypot(x - last.x, y - last.y);
    // How deep a point sits in the slot, 0 to 1. The slot spans x 25 to 57.5 and is 60 deep in the drawing.
    const slot = x > -0.352 && x < -0.024 && y < 0.11 ? Math.max(0, Math.min(1, (y + 0.5) / 0.6)) : 0;
    ring.push({ x, y, nx, ny, run, edge, w, slot });
  };
  for (const { a, b, r, convex } of segments(path, fillet)) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (!r) { add(a.x, a.y, -dy / d, dx / d); add(b.x, b.y, -dy / d, dx / d); continue; }
    const side = convex ? 1 : -1, h = Math.sqrt(Math.max(0, r * r - (d * d) / 4)) / d;
    const cx = (a.x + b.x) / 2 + side * dy * h, cy = (a.y + b.y) / 2 - side * dx * h;
    const from = Math.atan2(a.y - cy, a.x - cx);
    const turn = -side * 2 * Math.asin(Math.min(1, d / 2 / r));
    const steps = r > 0.2 ? 40 : 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, c = Math.cos(from + turn * t), s = Math.sin(from + turn * t);
      // The rainbow: the middle of the small outer corners, and one thin line low on the big one.
      const band = r > 0.2 ? Math.min(1, Math.max(0, (t - 0.67) / 0.11)) : t;
      add(cx + r * c, cy + r * s, side * c, side * s, band, convex ? Math.sin(Math.PI * band) : 0);
    }
  }
  return ring;
}

/** A bar with this outline, its front face at z 0, running back along -z. stretch() changes its length without touching the bevels. */
export function bar(path: string, { bevel = 0.012, fillet = 0.02 } = {}) {
  const ring = outline(path, fillet), n = ring.length;
  const pos: number[] = [], nor: number[] = [], tan: number[] = [], uv: number[] = [], rim: number[] = [], cave: number[] = [], back: number[] = [], index: number[] = [];
  const row = (inset: number, z: number, nz: number, end: 0 | 1, dim: number, round = false) => {
    const k = Math.sqrt(1 - nz * nz);
    for (const p of ring) {
      pos.push(p.x - p.nx * inset, p.y - p.ny * inset, z);
      nor.push(p.nx * k, p.ny * k, nz);
      // The bevel is cut around the outline, the sides are brushed along the length.
      if (round) { tan.push(p.ny, -p.nx, 0, 1); uv.push(0.3 + nz * 0.02, p.run); } else { tan.push(0, 0, 1, 1); uv.push(p.run, z); }
      rim.push(p.w, p.edge);
      cave.push(p.slot * dim);
      back.push(end);
    }
  };
  const STEPS = 5;
  for (let i = 0; i <= STEPS; i++) { const a = (i / STEPS) * Math.PI / 2; row(bevel * (1 - Math.sin(a)), -bevel * (1 - Math.cos(a)), Math.cos(a), 0, 0.35 + 0.15 * (i / STEPS), true); }
  row(0, -bevel, 0, 0, 0.5);
  row(0, -0.22, 0, 0, 1); // light falls a little way into the slot from the front
  row(0, 0.22, 0, 1, 1);
  row(0, bevel, 0, 1, 0.5);
  for (let i = STEPS; i >= 0; i--) { const a = (i / STEPS) * Math.PI / 2; row(bevel * (1 - Math.sin(a)), bevel * (1 - Math.cos(a)), -Math.cos(a), 1, 0.5, true); }
  const rows = pos.length / 3 / n;
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < n; i++) {
    const a = r * n + i, b = r * n + ((i + 1) % n), c = a + n, d = b + n;
    index.push(a, b, c, b, d, c);
  }
  // The two flat ends, brushed across. A negative cave marks them and says where on the face a point is.
  const flat = ring.map((p) => new Vector2(p.x - p.nx * bevel, p.y - p.ny * bevel));
  const faces = ShapeUtils.triangulateShape(flat, []);
  for (const end of [0, 1] as const) {
    const base = pos.length / 3, nz = end ? -1 : 1;
    for (const p of flat) { pos.push(p.x, p.y, 0); nor.push(0, 0, nz); tan.push(1, 0, 0, 1); uv.push(p.y + 3, p.x); rim.push(0, 0.5); cave.push(-0.02 - (0.6 + p.x * 0.55 - p.y * 0.35)); back.push(end); }
    for (const [a, b, c] of faces) {
      const up = (flat[b].x - flat[a].x) * (flat[c].y - flat[a].y) - (flat[b].y - flat[a].y) * (flat[c].x - flat[a].x) > 0;
      if (up !== !!end) index.push(base + a, base + b, base + c); else index.push(base + a, base + c, base + b);
    }
  }
  const geo = new BufferGeometry();
  const f = (a: number[], size: number) => new BufferAttribute(new Float32Array(a), size);
  geo.setAttribute("position", f(pos, 3)).setAttribute("normal", f(nor, 3)).setAttribute("tangent", f(tan, 4)).setAttribute("uv", f(uv, 2)).setAttribute("rim", f(rim, 2)).setAttribute("cave", f(cave, 1));
  geo.setIndex(index);
  let length = 0;
  const sides = rows * n;
  const stretch = (next: number) => {
    if (Math.abs(next - length) < 1e-5) return;
    length = next;
    const p = geo.attributes.position as BufferAttribute, t = geo.attributes.uv as BufferAttribute;
    for (let i = 0; i < back.length; i++) if (back[i]) { p.setZ(i, pos[i * 3 + 2] - next); if (i < sides && uv[i * 2 + 1] === pos[i * 3 + 2]) t.setY(i, pos[i * 3 + 2] - next); }
    p.needsUpdate = t.needsUpdate = true;
  };
  return { geo, stretch };
}

/** The front edge of the slot as a thin flat band: the line of light on the slice that is working. */
export function slotLine(path: string, width: number, inset: number) {
  const ring = outline(path, 0.02).filter((p) => p.slot > 0.06);
  const pos: number[] = [], index: number[] = [];
  ring.forEach((p, i) => {
    const x = p.x + p.nx * inset, y = p.y + p.ny * inset;
    pos.push(x, y, 0, x, y, -width);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geo.setIndex(index);
  return geo;
}
