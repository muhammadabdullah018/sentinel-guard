import {
  BackSide, CanvasTexture, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, ShaderMaterial,
  SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from "three";
import { MARK_PATH } from "../mark";
import { bar, slotLine } from "./shape";
import type { Pose } from "./poses";

// The slot as its own block, a hair smaller than the hole it closes.
const PLUG_PATH = "M25.5 100V44.6A4.5 4.5 0 0 1 30 40.1H36.2A4.5 4.5 0 0 1 40.6 43.4L56.8 100Z";
// The sheet stands in the middle of the slot and leans with it.
const LEAN = Math.atan2(8, 56), MID = { x: -0.232, y: -0.2 };

/** A photo studio written as one function of direction: a bright grey room, white strip lights, black flags for contrast. */
function studio(renderer: WebGLRenderer) {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 d;
      float box(vec3 n,vec3 c,vec3 up,vec2 size,float soft){
        c=normalize(c);vec3 u=normalize(cross(up,c)),v=cross(c,u);float k=dot(n,c);if(k<=0.)return 0.;
        vec2 p=abs(vec2(dot(n,u),dot(n,v))/k);
        return (1.-smoothstep(size.x-soft,size.x+soft,p.x))*(1.-smoothstep(size.y-soft,size.y+soft,p.y));
      }
      // A light that runs along the bar, at an angle around it: 90 is straight above, 0 is the right side.
      float strip(vec3 n,float deg,float width,float soft){float a=radians(deg);return box(n,vec3(cos(a),sin(a),.05),vec3(0,0,1),vec2(width,6.),soft);}
      void main(){vec3 n=normalize(d);
        float l=mix(.66,.9,smoothstep(-.9,.9,n.y))-.1*smoothstep(-.2,1.,-n.z);
        l+=1.05*box(n,vec3(-.78,-.12,.5),vec3(.2,1,0),vec2(.12,.6),.2);
        l=mix(l,.34,strip(n,121.,.1,.08));
        l=mix(l,1.9,strip(n,84.,.3,.1));
        l=mix(l,.42,strip(n,43.,.13,.12));
        l=mix(l,1.5,strip(n,14.,.09,.06));
        l=mix(l,.46,strip(n,-56.,.3,.3));
        gl_FragColor=vec4(vec3(l),1.);}`,
  });
  const room = new Scene(), ball = new SphereGeometry(10, 48, 32);
  room.add(new Mesh(ball, material));
  const maker = new PMREMGenerator(renderer);
  const target = maker.fromScene(room, 0);
  maker.dispose(); ball.dispose(); material.dispose();
  return target;
}

/** Brush lines: thousands of short scratches along the length, made once with a fixed seed so the stills and the live scene agree. */
function brush() {
  const n = 512, data = new Uint8Array(n * n * 4), v = new Float32Array(n * n).fill(0.5);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = 0; x < n; x++) { const base = (rnd() - 0.5) * 0.12; for (let y = 0; y < n; y++) v[y * n + x] += base; }
  for (let i = 0; i < 9000; i++) {
    const x = (rnd() * n) | 0, y = (rnd() * n) | 0, len = 30 + rnd() * 300, amount = (rnd() - 0.5) * 0.3;
    for (let j = 0; j < len; j++) v[((y + j) % n) * n + x] += amount * Math.sin((Math.PI * j) / len);
  }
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

/** The message as a sheet of paper: grey bars for lines, one orange mark. No real words, the page shows those. */
function paper() {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = "#0c0d0e"; g.fillRect(64, 64, 300, 22);
  g.fillStyle = "#c9cbcf";
  [[820], [880], [520, 300], [790], [640]].forEach((parts, i) => { let x = 64; for (const w of parts) { g.fillRect(x, 150 + i * 58, w, 14); x += w + 40; } });
  g.fillStyle = "#ff4b12"; g.beginPath(); g.arc(604, 273, 11, 0, 7); g.fill();
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return map;
}

export function createMetal(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.toneMapping = NeutralToneMapping;
  const scene = new Scene(), camera = new PerspectiveCamera(), light = studio(renderer);
  scene.environment = light.texture;

  const brushed = brush(), metal = aluminium(brushed);
  const whole = bar(MARK_PATH), slice = bar(MARK_PATH), plug = bar(PLUG_PATH, { bevel: 0.008, fillet: 0.006 });
  const line = slotLine(MARK_PATH, 0.012, 0.003);
  const body = new Mesh(whole.geo, metal), stopper = new Mesh(plug.geo, metal);
  const slices = [0, 1, 2].map(() => {
    const ember = new MeshBasicMaterial({ color: 0xff4b12, transparent: true, side: DoubleSide, toneMapped: false });
    const g = new Group(), glow = new Mesh(line, ember);
    glow.position.z = -0.014;
    g.add(new Mesh(slice.geo, metal), glow);
    return { g, ember, glow };
  });
  const print = paper(), sheetShape = new PlaneGeometry(0.9, 0.5), sheetInk = new MeshBasicMaterial({ map: print, transparent: true, side: DoubleSide, toneMapped: false });
  const sheet = new Mesh(sheetShape, sheetInk);
  sheet.rotation.set(0, Math.PI / 2, LEAN, "ZYX");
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
    sheet.position.set(MID.x, MID.y, p.sheet);

    const az = (p.az + nudgeX) * Math.PI / 180, el = (p.el + nudgeY) * Math.PI / 180;
    look.set(p.tx, p.ty, p.tz);
    camera.position.set(look.x + Math.sin(az) * Math.cos(el) * p.dist, look.y + Math.sin(el) * p.dist, look.z + Math.cos(az) * Math.cos(el) * p.dist);
    camera.lookAt(look);
    camera.rotateZ(p.roll * Math.PI / 180);
    const aspect = width / height, fit = Math.min(1, aspect / 1.6), near = 0.2, f = 2 * p.size * p.dist;
    camera.projectionMatrix.makePerspective(-near * aspect / f, near * aspect / f, near / f, -near / f, near, 60);
    place.set(fit, 0, 0, p.ax + (p.ox * fit * 2) / aspect, 0, fit, 0, p.ay + p.oy * fit * 2, 0, 0, 1, 0, 0, 0, 0, 1);
    camera.projectionMatrix.premultiply(place);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  return {
    renderer,
    resize(w: number, h: number, ratio: number) { width = w; height = h; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); },
    pose,
    draw: () => renderer.render(scene, camera),
    /** Every part is shown once, so nothing has to be compiled in the middle of a scroll. */
    ready() { scene.traverse((o) => { o.visible = true; }); return renderer.compileAsync(scene, camera); },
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
export type Metal = ReturnType<typeof createMetal>;
