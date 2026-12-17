/**
 * The caustic in a cup.
 *
 *   The question     Where does the bright curve in a cup come from?
 *   What you change  Where the lamp is (drag it: inside the cup, onto the rim,
 *                    outside, and off the edge of the window, which sends it
 *                    infinitely far away), how many rays it sends, and the
 *                    cup's shape: one slider squashes the circle to an ellipse.
 *   What you read    The curve the reflected rays leave; and at the small ring,
 *                    how many reflected rays pass through that point.
 *   What you inspect Drag the ring, or tap anywhere in the cup: the rays
 *                    through that point are drawn. Crossing the bright curve
 *                    two of them merge and vanish, which is why light piles
 *                    up there.
 *
 * Words on the page: "rays" and "squash" on the sliders, and the count beside
 * the ring.
 *
 * Squashed, the cup has two foci, marked by two small dots, and the lamp
 * catches on them as it does on the rim. A lamp on one focus sends every
 * reflected ray through the other: the curve collapses to a point.
 *
 * The cup is a circular mirror seen from above. Each ray is followed for one
 * reflection only (the talk's title picture, demos/title-caustic, drew three;
 * later bounces make further curves, a second idea). Nothing is drawn on top
 * of the rays to mark the curve: the rays make it. With few rays you see
 * straight lines that all touch one curve; with thousands the lines blur into
 * light and the curve is the bright part. The slider is that passage.
 *
 * How it is drawn. The rays are thin lines added up, as light adds, into an
 * off-screen picture that holds real numbers (so a pixel crossed by a thousand
 * rays is a thousand times one crossed by one, not clipped at white), and that
 * picture is then shown through one curve that turns amount of light into
 * color. Every ray carries the same light whatever the slider says, so the
 * slider changes how finely the light is divided and not how much there is.
 * On paper the same amounts are shown as ink instead of light.
 *
 * Light from a lamp outside the cup comes in over the rim: the wall is drawn
 * as a ring but only reflects from the inside.
 *
 * Counts (checked from node against optics.ts, round and squashed): with the
 * lamp inside the cup a point receives 2 or 4 reflected rays; with the lamp on
 * the rim or outside it receives 1 or 3; with the lamp on a focus, 2.
 *
 * Query: ?look=dark; ?lamp=x,y in cup radii from the cup's centre, or
 * ?lamp=far,<degrees> for a lamp infinitely far in that direction;
 * ?rays=<32..6000>; ?squash=<0..0.5>; ?at=x,y the ring; ?probe=off hides it.
 */

import * as THREE from 'three';
import { BACKGROUND, C, PAPER, flat } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline, segments, type Pt } from '@/lines';
import { label, setText } from '@/text';
import { traceRays, raysThrough, rayVia, level, type Cup, type Lamp } from './optics';
import type { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const qs = new URLSearchParams(location.search);
const page = createPage({ title: 'The caustic in a cup', caption: '' });
const { stage, bar, drag } = page;
stage.duration = 1e6; // nothing here runs on the clock

// ── numbers ──────────────────────────────────────────────────────────────────
const N_MIN = 32, N_MAX = 6000;
/** How far back a ray from a lamp too distant to draw is started. */
const REACH = 14;
/** The lamp catches on the rim from this far away (cup radii). */
const CATCH = 0.04;
/** The ring stays this far inside the wall. */
const PROBE_MAX = 0.955;
/** The light an average point of the cup holds, before the color curve. */
const FIELD = 0.07;
const MAX_THROUGH = 8;
/** The most the cup is squashed: its short axis is 1 - SQUASH_MAX of its long one. */
const SQUASH_MAX = 0.5;
/** The lamp catches on a focus from this far away. */
const FOCUS_CATCH = 0.045;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fromSlider = (s: number) => Math.round(N_MIN * (N_MAX / N_MIN) ** s);
const toSlider = (n: number) => Math.log(n / N_MIN) / Math.log(N_MAX / N_MIN);

const state = {
  /** The lamp's handle, in cup radii from the cup's centre. */
  lamp: [-1.48, 0.93] as [number, number],
  /** Pushed against the edge of the window: the lamp is infinitely far away. */
  far: false,
  n: 420,
  /** 0 is the round cup; the cup is the ellipse with half-axes 1 and 1 - squash. */
  squash: 0,
  /** -1 or 1 while the lamp sits on that focus (it then follows the focus as the cup is squashed). */
  onFocus: 0,
  probe: [0.6, -0.37] as [number, number],
  probeOn: qs.get('probe') !== 'off',
  /** Has the person (or the address) placed the lamp or the ring? If not, the layout does. */
  placedLamp: false,
  placedProbe: false,
};
/** 0 with the lamp where its handle is, 1 with it gone to infinity; eased between. */
let farT = 0;
let dirty = true;

{
  const l = (qs.get('lamp') ?? '').split(',');
  if (l[0] === 'far' && Number.isFinite(Number(l[1]))) {
    const a = (Number(l[1]) * Math.PI) / 180;
    state.lamp = [3 * Math.cos(a), 3 * Math.sin(a)];
    state.far = true;
    farT = 1;
    state.placedLamp = true;
  } else if (l.length === 2 && l.every((v) => v !== '' && Number.isFinite(Number(v)))) {
    state.lamp = [Number(l[0]), Number(l[1])];
    state.placedLamp = true;
  }
  const p = (qs.get('at') ?? '').split(',').map(Number);
  if (p.length === 2 && p.every(Number.isFinite)) {
    const r = Math.hypot(p[0]!, p[1]!);
    const k = r > PROBE_MAX ? PROBE_MAX / r : 1;
    state.probe = [p[0]! * k, p[1]! * k];
    state.placedProbe = true;
  }
  const n = Number(qs.get('rays'));
  if (qs.get('rays') !== null && Number.isFinite(n)) state.n = clamp(Math.round(n), N_MIN, N_MAX);
  const q = Number(qs.get('squash'));
  if (qs.get('squash') !== null && Number.isFinite(q)) state.squash = clamp(q, 0, SQUASH_MAX);
}

/** The cup's shape. */
const cup = (): Cup => ({ a: 1, b: 1 - state.squash });
/** How far the foci are from the centre, along the long axis. */
const focal = () => Math.sqrt(Math.max(0, 1 - (1 - state.squash) ** 2));

/** The lamp the optics sees. */
function lamp(): Lamp {
  const [x, y] = state.lamp;
  if (level(cup(), x, y) < 1) return { inside: true, x, y };
  const r = Math.hypot(x, y);
  return { inside: false, ux: x / r, uy: y / r, invD: (1 - farT) / r };
}

// ── layout: the cup is centred on (0, CY), its long half-axis 1 ──────────────
let CY = -0.1;
/** World units to one CSS pixel, and to one pixel of the drawing buffer. */
let perPx = 0.004;
/** The box the lamp's handle may move in, in cup coordinates. */
const box = { x: 2, y0: -1.1, y1: 1.3 };
const cam = stage.camera as THREE.OrthographicCamera;

// ── the light: rays added up off-screen, then shown through one curve ────────
const rayScene = new THREE.Scene();
rayScene.background = new THREE.Color(0x000000);
const SEGS = N_MAX * 2;
const rayLines = segments(new Array(SEGS * 6).fill(0), new Array(SEGS * 6).fill(0), { width: 1, additive: true });
rayLines.frustumCulled = false;
rayScene.add(rayLines);
const rayGeom = rayLines.geometry as LineSegmentsGeometry;
const rayMat = rayLines.material as LineMaterial;
const posBuf = (rayGeom.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
const colBuf = (rayGeom.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data;
const traced = new Float32Array(N_MAX * 6);

const target = new THREE.WebGLRenderTarget(4, 4, {
  type: THREE.HalfFloatType,
  format: THREE.RGBAFormat,
  depthBuffer: false,
  samples: 4,
  minFilter: THREE.NearestFilter,
  magFilter: THREE.NearestFilter,
});
const rgb = (hex: number) => new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
const show = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    uniforms: {
      map: { value: target.texture },
      bg: { value: rgb(BACKGROUND) },
      paper: { value: PAPER ? 1 : 0 },
      inkOut: { value: rgb(C.ochre) },
      inkIn: { value: rgb(C.slate) },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // Red holds the reflected light, green the light on its way in. The values
    // written are display values, so no color-space step follows.
    fragmentShader: `
      uniform sampler2D map; uniform vec3 bg; uniform float paper; uniform vec3 inkOut; uniform vec3 inkIn;
      varying vec2 vUv;
      void main() {
        vec4 x = max(texture2D(map, vUv), 0.0);
        vec3 col;
        if (paper > 0.5) {
          col = mix(bg, inkIn, 0.5 * (1.0 - exp(-1.3 * x.g)));
          col = mix(col, inkOut, 1.0 - exp(-1.6 * x.r));
          col *= exp(-0.05 * x.r * vec3(0.5, 0.8, 1.0));
        } else {
          vec3 e = x.r * vec3(2.3, 1.35, 0.5) + x.g * vec3(0.5, 0.56, 0.66);
          col = 1.0 - (1.0 - bg) * exp(-e);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  }),
);
show.frustumCulled = false;
show.renderOrder = -10;
stage.add(show);

// ── things drawn on top ──────────────────────────────────────────────────────
const circle = (n: number, r: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), 0] as Pt);
const INK = C.bone;

const wall = polyline(circle(256, 1), { color: C.slate, width: 3 });
wall.position.z = 0.1;
stage.add(wall);
let wallB = 1;
// The two foci of a squashed cup.
const foci = [-1, 1].map(() => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(2.4, 20), flat(C.slate));
  m.position.z = 0.2;
  m.visible = false;
  stage.add(m);
  return m;
});

// The lamp: a dot in a ring. The ring is the handle; the dot is the lamp, and
// it goes when the lamp has gone to infinity.
const lampMark = new THREE.Group();
const lampDot = new THREE.Mesh(new THREE.CircleGeometry(4.5, 28), flat(INK));
const lampRing = polyline(circle(40, 9), { color: INK, width: 2 });
lampMark.add(lampDot, lampRing);
lampMark.position.z = 0.4;
stage.add(lampMark);

// The ring, the rays through it, and how many there are.
const probeMark = new THREE.Group();
const probeRing = polyline(circle(32, 6.5), { color: INK, width: 2 });
probeMark.add(probeRing);
probeMark.position.z = 0.4;
stage.add(probeMark);
const through = Array.from({ length: MAX_THROUGH }, () => {
  const l = polyline([[0, 0, 0], [0, 0, 0], [0, 0, 0]], { color: INK, width: 2.2 });
  l.position.z = 0.3;
  l.visible = false;
  stage.add(l);
  return l;
});
const countText = label('', { size: 0.07, color: PAPER ? INK : 0xfbf8f1, anchorX: 'left', anchorY: 'bottom' });
countText.position.z = 0.5;
stage.add(countText);
let throughCount = 0;

// ── tracing and drawing ──────────────────────────────────────────────────────
function rebuild(): void {
  const K = cup();
  if (K.b !== wallB) {
    wallB = K.b;
    setPolyline(wall, circle(256, 1).map((p) => [(p as number[])[0]!, (p as number[])[1]! * K.b, 0] as Pt));
  }
  const f = focal();
  foci.forEach((m, i) => {
    m.visible = state.squash > 0.02;
    m.position.set((i ? 1 : -1) * f, CY, 0.2);
    m.scale.setScalar(perPx);
  });
  if (state.onFocus) state.lamp = [state.onFocus * f, 0];
  if (state.probeOn) {
    const g = level(K, state.probe[0], state.probe[1]);
    if (g > PROBE_MAX) state.probe = [(state.probe[0] * PROBE_MAX) / g, (state.probe[1] * PROBE_MAX) / g];
  }
  const L = lamp();
  const bufH = stage.renderer.getDrawingBufferSize(new THREE.Vector2()).y;
  const dpr = bufH / Math.max(stage.canvas.clientHeight, 1);
  // Line weight: 1.1 CSS pixels with a few dozen rays, thinning to a hairline.
  const thin = clamp(Math.log(state.n / N_MIN) / Math.log(2000 / N_MIN), 0, 1);
  const wDev = Math.max(1, (1.1 - 0.6 * thin) * dpr);
  rayMat.linewidth = (wDev * 1080) / bufH;
  // Each ray's share of the light. An average point of the cup is crossed by
  // n w (1.3 R) / (pi R^2) rays of width w, and should hold FIELD. A squashed
  // cup of half-axes 1 and b counts as a round one of radius sqrt(b).
  const rDev = Math.sqrt(K.b) / (perPx / dpr);
  const a = (FIELD * Math.PI * rDev) / (1.3 * state.n * wDev);
  const aIn = 0.3 * a;

  const count = traceRays(K, L, state.n, REACH, traced);
  const pos = posBuf.array as Float32Array;
  const col = colBuf.array as Float32Array;
  for (let i = 0; i < count; i++) {
    const t = i * 6;
    let o = i * 12;
    // in: lamp to wall
    pos[o] = traced[t]!;
    pos[o + 1] = traced[t + 1]! + CY;
    pos[o + 2] = 0;
    pos[o + 3] = traced[t + 2]!;
    pos[o + 4] = traced[t + 3]! + CY;
    pos[o + 5] = 0;
    col[o] = 0; col[o + 1] = aIn; col[o + 2] = 0; col[o + 3] = 0; col[o + 4] = aIn; col[o + 5] = 0;
    // out: wall to wall
    o += 6;
    pos[o] = traced[t + 2]!;
    pos[o + 1] = traced[t + 3]! + CY;
    pos[o + 2] = 0;
    pos[o + 3] = traced[t + 4]!;
    pos[o + 4] = traced[t + 5]! + CY;
    pos[o + 5] = 0;
    col[o] = a; col[o + 1] = 0; col[o + 2] = 0; col[o + 3] = a; col[o + 4] = 0; col[o + 5] = 0;
  }
  posBuf.needsUpdate = true;
  colBuf.needsUpdate = true;
  rayGeom.instanceCount = count * 2;

  // the marks
  const s = perPx;
  lampMark.position.set(state.lamp[0], state.lamp[1] + CY, 0.4);
  lampMark.scale.setScalar(s);
  lampDot.scale.setScalar(L.inside ? 1 : Math.max(0, 1 - farT));
  wall.position.y = CY;

  throughCount = 0;
  probeMark.visible = state.probeOn;
  countText.visible = state.probeOn;
  if (state.probeOn) {
    const [x, y] = state.probe;
    const hits = raysThrough(K, L, x, y).slice(0, MAX_THROUGH);
    throughCount = hits.length;
    hits.forEach((phi, i) => {
      const r = rayVia(K, L, phi, REACH);
      setPolyline(through[i]!, [[r[0], r[1] + CY, 0], [r[2], r[3] + CY, 0], [r[4], r[5] + CY, 0]]);
    });
    probeMark.position.set(x, y + CY, 0.4);
    probeMark.scale.setScalar(s);
    setText(countText, String(throughCount));
    const size = 22 * s;
    if (countText.fontSize !== size) {
      countText.fontSize = size;
      countText.sync();
    }
    // Beside the ring, on the side away from the wall.
    const left = x > 0.55;
    if (countText.anchorX !== (left ? 'right' : 'left')) {
      countText.anchorX = left ? 'right' : 'left';
      countText.sync();
    }
    countText.position.set(x + (left ? -12 : 12) * s, y + CY + 7 * s, 0.5);
  }
  through.forEach((l, i) => (l.visible = i < throughCount));

  // the light itself
  const r = stage.renderer;
  const prev = r.getRenderTarget();
  r.setRenderTarget(target);
  r.render(rayScene, cam);
  r.setRenderTarget(prev);
}

/** Keep the off-screen picture the size of the canvas, and the pixel scale current. */
function measure(): void {
  const size = stage.renderer.getDrawingBufferSize(new THREE.Vector2());
  if (size.x !== target.width || size.y !== target.height) {
    target.setSize(size.x, size.y);
    dirty = true;
  }
  const p = (cam.right - cam.left) / Math.max(stage.canvas.clientWidth, 1);
  if (Math.abs(p - perPx) > 1e-7) {
    perPx = p;
    dirty = true;
  }
  // Line weights in CSS pixels. The shared lines are authored against a frame
  // 1080 high and scale with the window, which on a tall phone makes them heavy.
  const k = 1080 / Math.max(stage.canvas.clientHeight, 1);
  (wall.material as LineMaterial).linewidth = 1.4 * k;
  (lampRing.material as LineMaterial).linewidth = 1.2 * k;
  (probeRing.material as LineMaterial).linewidth = 1.2 * k;
  for (const l of through) (l.material as LineMaterial).linewidth = 1 * k;
  const m = 16 * perPx;
  box.x = cam.right - m;
  box.y0 = cam.bottom + m - CY;
  box.y1 = cam.top - m - CY;
}

// ── moving things ────────────────────────────────────────────────────────────
function moveLamp(x: number, y: number): void {
  const cx = clamp(x, -box.x, box.x);
  const cy = clamp(y, box.y0, box.y1);
  const K = cup();
  const g = level(K, cx, cy);
  // Against the edge of the window, and outside the cup: gone to infinity.
  state.far = (cx !== x || cy !== y) && g > 1;
  state.onFocus = 0;
  const f = focal();
  if (!state.far && state.squash > 0.02 && Math.abs(cy) < FOCUS_CATCH && Math.abs(Math.abs(cx) - f) < FOCUS_CATCH) {
    // On a focus.
    state.onFocus = cx < 0 ? -1 : 1;
    state.lamp = [state.onFocus * f, 0];
  } else if (!state.far && Math.abs(g - 1) * Math.hypot(cx, cy) < CATCH) {
    // On the rim (a hair outside, so that all its light goes into the cup).
    const k = (1 + 1e-9) / g;
    state.lamp = [cx * k, cy * k];
  } else state.lamp = [cx, cy];
  state.placedLamp = true;
  dirty = true;
}
function moveProbe(x: number, y: number): void {
  const g = level(cup(), x, y);
  const k = g > PROBE_MAX ? PROBE_MAX / g : 1;
  state.probe = [x * k, y * k];
  state.probeOn = true;
  state.placedProbe = true;
  dirty = true;
}

drag.add({
  get: () => [state.lamp[0], state.lamp[1] + CY, 0],
  set: (p) => moveLamp(p.x, p.y - CY),
  pick: 30,
});
drag.add({
  get: () => [state.probe[0], state.probe[1] + CY, 0],
  set: (p) => moveProbe(p.x, p.y - CY),
  pick: 28,
  enabled: () => state.probeOn,
});

// A press in the cup that is not on a handle puts the ring there, and the same
// press then drags it (this runs before the dragger's own listener, which
// finds the ring under the pointer). A press outside the cup puts it away.
stage.canvas.addEventListener(
  'pointerdown',
  (e) => {
    const r = stage.canvas.getBoundingClientRect();
    const x = cam.left + ((e.clientX - r.left) / r.width) * (cam.right - cam.left);
    const y = cam.top - ((e.clientY - r.top) / r.height) * (cam.top - cam.bottom) - CY;
    const near = (p: [number, number], px: number) => Math.hypot(p[0] - x, p[1] - y) <= px * perPx;
    if (near(state.lamp, 30) || (state.probeOn && near(state.probe, 28))) return;
    if (level(cup(), x, y) < 0.985) moveProbe(x, y);
    else if (state.probeOn) {
      state.probeOn = false;
      dirty = true;
    }
  },
  { capture: true },
);

bar.slider('rays', { min: 0, max: 1, step: 0.001, value: toSlider(state.n) }, (v) => {
  state.n = fromSlider(v);
  dirty = true;
});
bar.slider('squash', { min: 0, max: SQUASH_MAX, step: 0.005, value: state.squash }, (v) => {
  state.squash = v;
  dirty = true;
});

// ── layout ───────────────────────────────────────────────────────────────────
page.onLayout((aspect) => {
  const tall = isTall(aspect);
  // The cup sits a little low, leaving the top of the window for the title.
  if (tall) {
    CY = -0.08;
    stage.setContent(1.2, 1.75);
  } else {
    CY = -0.1;
    stage.setContent(2.0, 1.3);
  }
  measure();
  // Until someone moves it, the lamp starts outside the cup, up and to the left.
  if (!state.placedLamp) {
    const a = ((tall ? 118 : 148) * Math.PI) / 180;
    const d = tall ? 1.6 : 1.75;
    state.lamp = [d * Math.cos(a), d * Math.sin(a)];
  } else if (!state.far) {
    state.lamp = [clamp(state.lamp[0], -box.x, box.x), clamp(state.lamp[1], box.y0, box.y1)];
  }
  if (state.far) {
    // Keep a far lamp's handle on the edge, in its direction.
    const r = Math.hypot(state.lamp[0], state.lamp[1]) || 1;
    const ux = state.lamp[0] / r, uy = state.lamp[1] / r;
    const k = Math.min(box.x / Math.max(Math.abs(ux), 1e-6), (uy > 0 ? box.y1 : -box.y0) / Math.max(Math.abs(uy), 1e-6));
    state.lamp = [ux * k, uy * k];
  }
  if (!state.placedProbe) {
    const r = Math.hypot(state.lamp[0], state.lamp[1]) || 1;
    state.probe = [(-0.7 * state.lamp[0]) / r, (-0.7 * state.lamp[1]) / r];
  }
  dirty = true;
});

stage.frame((_t, dt) => {
  const goal = state.far ? 1 : 0;
  if (farT !== goal) {
    farT += (goal - farT) * (1 - Math.exp(-8 * dt));
    if (Math.abs(goal - farT) < 1e-3 || dt === 0) farT = goal;
    dirty = true;
  }
  measure();
  if (dirty) {
    dirty = false;
    rebuild();
  }
});
stage.start();

(window as unknown as { __demo: unknown }).__demo = {
  state,
  lamp,
  moveLamp,
  moveProbe,
  cup,
  focal,
  box,
  get through() { return throughCount; },
  get farT() { return farT; },
  get perPx() { return perPx; },
  get rays() { return rayGeom.instanceCount / 2; },
};
