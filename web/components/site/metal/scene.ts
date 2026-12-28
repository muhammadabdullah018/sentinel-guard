import {
  CanvasTexture, CubeTexture, DataTexture, DataUtils, DoubleSide, Euler, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, RepeatWrapping, RGBAFormat,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from "three";
import { MARK_PATH } from "../mark";
import { bar, slotLine } from "./shape";
import type { Pose } from "./poses";

// The slot as its own block, a hair smaller than the hole it closes.
const PLUG_PATH = "M25.5 100V44.6A4.5 4.5 0 0 1 30 40.1H36.2A4.5 4.5 0 0 1 40.6 43.4L56.8 100Z";
// The sheet stands in the middle of the slot and leans with it.
const LEAN = Math.atan2(8, 56), MID = { x: -0.232, y: -0.2 };

/** The baked light: a cube of `size` with its rougher and rougher copies. A byte is the square root of the brightness, at most `brightest`. */
export const STUDIO = { size: 256, levels: 6, height: 504, brightest: 2.2 };

/** Where each face of each level lies in the picture: a row of six faces per level, the largest first. */
export function* tiles() {
  for (let level = 0, top = 0; level < STUDIO.levels; level++) {
    const size = STUDIO.size >> level;
    for (let face = 0; face < 6; face++) yield { level, face, size, left: face * size, top };
    top += size;
  }
}

/** The studio the metal reflects, from a picture made by studio.ts. */
async function studio() {
  const file = await fetch("/metal/studio.webp");
  if (!file.ok) throw new Error("no studio light");
  const picture = await createImageBitmap(await file.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
  c.width = picture.width; c.height = picture.height;
  g.drawImage(picture, 0, 0);
  picture.close();
  const one = DataUtils.toHalfFloat(1), steps = Array.from({ length: 256 }, (_, i) => DataUtils.toHalfFloat((i / 255) ** 2 * STUDIO.brightest));
  const levels: DataTexture[][] = [];
  for (const { level, size, left, top } of tiles()) {
    const seen = g.getImageData(left, top, size, size).data, light = new Uint16Array(seen.length);
    for (let i = 0; i < light.length; i += 4) { light[i] = light[i + 1] = light[i + 2] = steps[seen[i]]; light[i + 3] = one; }
    (levels[level] ??= []).push(new DataTexture(light, size, size, RGBAFormat, HalfFloatType));
  }
  // three takes the number of extra levels as the roughest one, which leaves room for one more. It is never read.
  levels.push(levels[STUDIO.levels - 1].map((t) => new DataTexture(t.image.data!.slice(0, 64), 4, 4, RGBAFormat, HalfFloatType)));
  const map = new CubeTexture();
  map.format = RGBAFormat; map.type = HalfFloatType;
  map.image = levels[0];
  map.mipmaps = levels.slice(1).map((image) => ({ image })) as never;
  map.generateMipmaps = false; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter;
  map.isPMREMTexture = true; // it is filtered already
  map.needsUpdate = true;
  return map;
}

/** Lets the page answer the reader between two steps of the start. */
const breathe = () => new Promise<void>((go) => { setTimeout(go); });

/** Brush lines: thousands of short scratches along the length, made once with a fixed seed so the stills and the live scene agree. */
async function brush() {
  const n = 512, data = new Uint8Array(n * n * 4), v = new Float32Array(n * n).fill(0.5);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = 0; x < n; x++) { const base = (rnd() - 0.5) * 0.12; for (let y = 0; y < n; y++) v[y * n + x] += base; }
  for (let i = 0; i < 9000; i++) {
    if (i % 1000 === 0) await breathe();
    const x = (rnd() * n) | 0, y = (rnd() * n) | 0, len = 30 + rnd() * 300, amount = (rnd() - 0.5) * 0.3;
    for (let j = 0; j < len; j++) v[((y + j) % n) * n + x] += amount * Math.sin((Math.PI * j) / len);
  }
  await breathe();
  for (let i = 0; i < n * n; i++) { const c = Math.max(0, Math.min(255, v[i] * 255)); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = c; data[i * 4 + 3] = 255; }
  const map = new DataTexture(data, n, n);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(3.1, 0.5);
  map.generateMipmaps = true; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter; map.anisotropy = 8; map.needsUpdate = true;
  return map;
}

function aluminium(brushed: DataTexture) {
  const metal = new MeshPhysicalMaterial({ color: 0xd4d7db, metalness: 1, roughness: 0.62, roughnessMap: brushed, anisotropy: 0.75 });
  metal.onBeforeCompile = (s) => {
    s.vertexShader = `attribute vec2 rim;attribute float cave;varying vec2 vRim;varying float vCave;\n${s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRim=rim;vCave=cave;")}`;
    s.fragmentShader = `varying vec2 vRim;varying float vCave;\n${s.fragmentShader
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        float line=texelRoughness.g-.5;normal=normalize(normal+tbn[1]*line*.03);`)
      .replace("#include <opaque_fragment>", `
        outgoingLight*=1.+line*.12;
        float facing=dot(normalize(vViewPosition),normal);
        vec3 bow=.5+.5*cos(6.2831*(vRim.y*1.05-facing*.35+vec3(.02,.35,.68)));
        outgoingLight=mix(outgoingLight,outgoingLight*(.55+.9*bow)+.12*bow,vRim.x*.32);
        // On the flat ends (negative cave) a wide sheen that slides as the camera moves.
        float slide=-vCave+dot(normalize(vViewPosition),tbn[0])*.35;
        outgoingLight*=1.+step(vCave,-.001)*(.3*smoothstep(-.1,.32,slide)*(1.-smoothstep(.36,.9,slide))-.1+line*.1);
        outgoingLight*=mix(1.,.13,pow(clamp(vCave,0.,1.),.7));
        #include <opaque_fragment>`)}`;
  };
  return metal;
}

/**
 * The message as a sheet of paper: the letter of the page, drawn with the same words in the same places, and its marks.
 * shortcut: drawn once, so after a change of the window width its lines keep their old breaks. Draw it again in resize() if that is ever seen.
 */
function paper(letter: HTMLElement) {
  const w = letter.offsetWidth, h = letter.offsetHeight, k = Math.min(2, 2048 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = w * k; c.height = h * k;
  const g = c.getContext("2d")!;
  g.scale(k, k);
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
  g.strokeStyle = getComputedStyle(letter).borderTopColor; g.strokeRect(0.5, 0.5, w - 1, h - 1);
  g.textBaseline = "middle";
  // The page turns its letter while it arrives. It is measured flat, and turned back before anything is painted.
  const turned = letter.style.transform;
  letter.style.transform = "none";
  const at = letter.getBoundingClientRect(), range = document.createRange(), texts = document.createTreeWalker(letter, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const type = getComputedStyle(node.parentElement!), text = node.textContent!;
    g.fillStyle = type.color; g.font = `${type.fontWeight} ${type.fontSize} ${type.fontFamily}`;
    for (const word of text.matchAll(/\S+/g)) {
      // One piece per line, in case the word is broken.
      let from = word.index, line: DOMRect | null = null;
      const end = from + word[0].length;
      for (let i = from; i <= end; i++) {
        range.setStart(node, Math.min(i, end - 1)); range.setEnd(node, Math.min(i + 1, end));
        const box = range.getBoundingClientRect();
        if (line && (i === end || box.top > line.top + 4)) { g.fillText(text.slice(from, i), line.left - at.left, (line.top + line.bottom) / 2 - at.top); from = i; line = null; }
        line ??= box;
      }
    }
  }
  g.fillStyle = "#ff4b12";
  letter.querySelectorAll(".hid").forEach((mark) => { const m = mark.getBoundingClientRect(); g.fillRect((m.left + m.right) / 2 - at.left - 1, m.top - at.top, 2, m.height); });
  letter.style.transform = turned;
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return { map, wide: w / h };
}

/** Made in short steps, so that the page never stops answering. `letter` is the page's own message, for the sheet. */
export async function createMetal(canvas: HTMLCanvasElement, letter: HTMLElement) {
  const light = await studio(), brushed = await brush(), metal = aluminium(brushed);
  await breathe();
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.toneMapping = NeutralToneMapping;
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production"; // asking for them stops the page until the graphics chip answers
  const scene = new Scene(), camera = new PerspectiveCamera();
  scene.environment = light;
  await breathe();
  const whole = bar(MARK_PATH), slice = bar(MARK_PATH), plug = bar(PLUG_PATH, { bevel: 0.008, fillet: 0.006 });
  const line = slotLine(MARK_PATH, 0.012, 0.003);
  const body = new Mesh(whole.geo, metal), stopper = new Mesh(plug.geo, metal);
  const slices = [0, 1, 2].map(() => {
    const ember = new MeshBasicMaterial({ color: 0xff4b12, transparent: true, side: DoubleSide, forceSinglePass: true, toneMapped: false });
    const g = new Group(), glow = new Mesh(line, ember);
    glow.position.z = -0.014;
    g.add(new Mesh(slice.geo, metal), glow);
    return { g, ember, glow };
  });
  await document.fonts.ready;
  const { map: print, wide } = paper(letter), size = { x: 0.5 * wide, y: 0.5 }, sheetShape = new PlaneGeometry(size.x, size.y), sheetInk = new MeshBasicMaterial({ map: print, transparent: true, side: DoubleSide, forceSinglePass: true, toneMapped: false });
  const sheet = new Mesh(sheetShape, sheetInk);
  const inSlot = new Matrix4().makeRotationFromEuler(new Euler(0, Math.PI / 2, LEAN, "ZYX")), onPage = new Matrix4();
  const right = new Vector3(), up = new Vector3(), back = new Vector3(), edgeX = new Vector3(), edgeY = new Vector3();
  sheet.matrixAutoUpdate = false;
  scene.add(body, stopper, sheet, ...slices.map((s) => s.g));
  scene.traverse((o) => { o.frustumCulled = false; });

  let width = 1, height = 1;
  const place = new Matrix4(), look = new Vector3();

  function pose(p: Pose, nudgeX = 0, nudgeY = 0) {
    const apart = p.gap > 0.002, thick = p.len / 3;
    body.visible = !apart;
    if (!apart) whole.stretch(p.len);
    else slice.stretch(thick);
    slices.forEach(({ g, ember, glow }, i) => {
      g.visible = apart;
      const inside = Math.min(p.act - i, i + 1 - p.act), on = Math.min(1, Math.max(0, inside / 0.16)), k = on * on * (3 - 2 * on);
      g.position.set(0.03 * k, 0.14 * k, -i * (thick + p.gap));
      ember.opacity = k; glow.visible = k > 0.01;
    });
    stopper.visible = p.plug > 0.001;
    if (stopper.visible) { plug.stretch(p.len); stopper.position.set(-0.08 * (1 - p.plug), -1.05 * (1 - p.plug), 0); }
    sheet.visible = p.paper > 0.01; sheetInk.opacity = p.paper;

    const az = (p.az + nudgeX) * Math.PI / 180, el = (p.el + nudgeY) * Math.PI / 180;
    look.set(p.tx, p.ty, p.tz);
    camera.position.set(look.x + Math.sin(az) * Math.cos(el) * p.dist, look.y + Math.sin(el) * p.dist, look.z + Math.cos(az) * Math.cos(el) * p.dist);
    camera.lookAt(look);
    camera.rotateZ(p.roll * Math.PI / 180);
    const aspect = width / height, fit = Math.min(1, aspect / 1.6);
    if (sheet.visible) {
      sheet.matrix.copy(inSlot).setPosition(MID.x, MID.y, p.sheet);
      if (p.loose > 0) {
        // Exactly over the letter on the page, wherever that is at this moment, then turning into the slot.
        const unit = p.size * fit * height, page = new DOMMatrix(getComputedStyle(letter).transform), box = letter.getBoundingClientRect(), stage = canvas.getBoundingClientRect();
        const wide = letter.offsetWidth / unit / size.x, tall = letter.offsetHeight / unit / size.y;
        const x = (box.left + box.right) / 2 - stage.left - width / 2, y = (box.top + box.bottom) / 2 - stage.top - height / 2;
        camera.updateMatrix();
        camera.matrix.extractBasis(right, up, back);
        edgeX.copy(right).multiplyScalar(page.a * wide).addScaledVector(up, -page.b * wide);
        edgeY.copy(right).multiplyScalar(-page.c * tall).addScaledVector(up, page.d * tall);
        look.addScaledVector(right, (x - (p.ax * width) / 2) / unit - p.ox / p.size).addScaledVector(up, (-y - (p.ay / 2 + p.page) * height) / unit - p.oy / p.size);
        onPage.makeBasis(edgeX, edgeY, back).setPosition(look);
        sheet.matrix.elements.forEach((e, i, all) => { all[i] = e + (onPage.elements[i] - e) * p.loose; });
      }
    }
    const near = 0.2, f = 2 * p.size * p.dist;
    camera.projectionMatrix.makePerspective(-near * aspect / f, near * aspect / f, near / f, -near / f, near, 60);
    place.set(fit, 0, 0, p.ax + (p.ox * fit * 2) / aspect, 0, fit, 0, p.ay + (p.oy * fit + p.page) * 2, 0, 0, 1, 0, 0, 0, 0, 1);
    camera.projectionMatrix.premultiply(place);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  return {
    renderer,
    resize(w: number, h: number, ratio: number) { width = w; height = h; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); },
    pose,
    draw: () => renderer.render(scene, camera),
    /** Every part is compiled and drawn once, one by one, so nothing is made ready in the middle of a scroll. The canvas is still hidden. */
    async ready() {
      scene.traverse((o) => { o.visible = true; });
      await renderer.compileAsync(scene, camera);
      const parts = [body, stopper, sheet, ...slices.map((s) => s.g)];
      for (const part of parts) {
        parts.forEach((p) => { p.visible = p === part; });
        renderer.render(scene, camera);
        await breathe();
      }
    },
    /** The upper left corner of the front of a slice, in pixels of the canvas. */
    slice(i: number) {
      const g = slices[i]?.g;
      if (!g) return null;
      look.set(g.position.x - 0.575, g.position.y + 0.475, g.position.z).project(camera);
      return { x: (look.x + 1) / 2 * width, y: (1 - look.y) / 2 * height };
    },
    dispose() {
      [whole.geo, slice.geo, plug.geo, line, sheetShape, metal, sheetInk, print, brushed, light, ...slices.map((s) => s.ember)].forEach((o) => o.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
export type Metal = Awaited<ReturnType<typeof createMetal>>;
