/**
 * Color space.
 *
 *   The question     How does a whole spectrum become one color, and where do
 *                    all the colors sit?
 *   What you change  The spectrum of the light: pull its curve, or switch to a
 *                    single wavelength and slide it along the band.
 *   What you read    Left to right: the spectrum; the three weighings the eye
 *                    makes of it, one per cone, each a shaded area with its
 *                    number; and the point in space those three numbers name,
 *                    drawn in the color it is.
 *   What you inspect Turn the space round. Slide a single wavelength from
 *                    violet to red and the point runs along the colored rays:
 *                    light of one wavelength always lies on its own ray, and
 *                    every other color is inside the fan they make.
 *
 * The order (spectrum, three areas, one point) follows what worked for the
 * metamers page: each kind of curve has its own plot, and the row reads as
 * cause to effect. Each cone's curve shares a plot only with the product it
 * makes with the spectrum. The light here is just light: no lamp and surface.
 *
 * Words on the page: "long", "medium", "short" on the three weighings;
 * "shape" and "one wavelength" on the bar. Numbers: the three areas.
 *
 * The space is the unit cube (maths.ts): a flat spectrum of full height is the
 * far corner. Its three axes are drawn in the three weighings' colors, and
 * the point is reached from the origin by three steps in those colors, one
 * along each axis, so its coordinates can be read as lengths. The rays are the
 * directions of single wavelengths, each run out to the cube's wall. Light of
 * one wavelength is dim (a narrow sliver of the band), so its point sits near
 * the origin; its own ray is drawn heavily so it is plain which one it is on.
 *
 * The space is drawn by projecting it here, not with a 3D camera: the page is
 * otherwise flat, and this keeps the lines and text in the same units.
 *
 * Query: ?look=dark; ?mode=shape|one; ?nm=<wavelength> for the single
 * wavelength; ?yaw= and ?pitch= in degrees.
 */

import * as THREE from 'three';
import { BACKGROUND, C, flat, mix } from '../_shell/style';
import { createPage, isTall, P } from '../_shell/house';
import { polyline, setPolyline, segments, type Pt } from '@/lines';
import { label, setText } from '@/text';
import { xyzToDisplay } from '@/response';
import { NS, WL0, WL1, wavelength, RESP, measure, adapt, zeros, type Spectrum } from '../_shell/spectra';
import { through, shape } from '../metamers/maths';
import { CONES, CONE_PEAK, weigh, pure, narrow, type LMS } from './maths';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';
import type { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';

const qs = new URLSearchParams(location.search);
const page = createPage({ title: 'Color space', caption: '' });
const { stage, bar } = page;
stage.duration = 1e6; // nothing here runs on the clock
const cam = stage.camera as THREE.OrthographicCamera;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const num = (key: string, d: number) => (qs.get(key) !== null && Number.isFinite(Number(qs.get(key))) ? Number(qs.get(key)) : d);
const SECONDARY = new THREE.Color(P.secondary).getHex();
const CONE_NAMES = ['long', 'medium', 'short'] as const;
const CONE_COLORS = [C.rust, C.moss, C.blue];
const WHITE = measure(zeros().fill(1));

// ── state ────────────────────────────────────────────────────────────────────
const state = {
  mode: (qs.get('mode') === 'one' ? 'one wavelength' : 'shape') as 'shape' | 'one wavelength',
  /** The single wavelength, and how bright. */
  nm: clamp(num('nm', 520), WL0 + 8, WL1 - 8),
  height: 0.9,
  yaw: (num('yaw', 38) * Math.PI) / 180,
  pitch: (num('pitch', 22) * Math.PI) / 180,
};
/** The spectrum being shaped, kept while a single wavelength is shown. */
let shaped: Spectrum = through([0.22, 0.3, 0.5, 0.72, 0.8, 0.62, 0.42, 0.3, 0.24]);
const light = (): Spectrum => (state.mode === 'shape' ? shaped : narrow(state.nm, state.height, wavelength));
let dirty = true;

// ── layout ───────────────────────────────────────────────────────────────────
type Box = { x: number; y: number; w: number; h: number };
const L = {
  spectrum: { x: -4.4, y: -0.9, w: 3.0, h: 2.2 } as Box,
  cones: [0, 1, 2].map(() => ({ x: 0, y: 0, w: 1, h: 1 }) as Box),
  space: { x: 1.3, y: -1.6, w: 3.2, h: 3.2 } as Box,
};
let perPx = 0.005;
let narrowLayout = false;
const toX = (b: Box, nm: number) => b.x + ((nm - WL0) / (WL1 - WL0)) * b.w;

// ── drawing helpers ──────────────────────────────────────────────────────────
const lines: [Line2, number][] = [];
function line(n: number, color: number, cssWidth: number, z = 0): Line2 {
  const l = polyline(Array.from({ length: n }, () => [0, 0, 0] as Pt), { color, width: 2 });
  l.position.z = z;
  stage.add(l);
  lines.push([l, cssWidth]);
  return l;
}
const texts: [ReturnType<typeof label>, number][] = [];
function text(s: string, color: number, cssSize: number, anchorX: 'left' | 'right' | 'center', anchorY: 'top' | 'bottom' | 'middle') {
  const t = label(s, { size: 0.1, color, anchorX, anchorY });
  t.position.z = 0.5;
  stage.add(t);
  texts.push([t, cssSize]);
  return t;
}
/** The color of each wavelength, as the screen can show it. */
const HUE = Array.from({ length: NS + 1 }, (_, k) => {
  const { rgb } = xyzToDisplay(RESP[0]![k]!, RESP[1]![k]!, RESP[2]![k]!);
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
});
const BG = new THREE.Color(BACKGROUND);
/**
 * The area under a curve across the band: a band of NS quads whose top edge is
 * set each frame. Colored by wavelength (toward the page) or in one color.
 */
function area(color: number | null, strength: number) {
  const geom = new THREE.BufferGeometry();
  const pos = new Float32Array((NS + 1) * 2 * 3);
  const col = new Float32Array((NS + 1) * 2 * 3);
  const one = color === null ? null : new THREE.Color(color);
  const c = new THREE.Color();
  for (let k = 0; k <= NS; k++) {
    c.copy(BG).lerp(one ?? HUE[k]!, strength);
    col.set([c.r, c.g, c.b], k * 6);
    col.set([c.r, c.g, c.b], k * 6 + 3);
  }
  const idx: number[] = [];
  for (let k = 0; k < NS; k++) idx.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2);
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geom.setIndex(idx);
  const m = new THREE.Mesh(geom, flat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
  m.position.z = -0.2;
  m.frustumCulled = false;
  stage.add(m);
  return (b: Box, value: (k: number) => number) => {
    for (let k = 0; k <= NS; k++) {
      const x = toX(b, wavelength(k));
      pos.set([x, b.y, 0, x, b.y + value(k) * b.h, 0], k * 6);
    }
    (geom.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };
}
/** A strip of the colors of the wavelengths, to stand for a plot's horizontal axis. */
function strip() {
  const fill = area(null, 1);
  return (b: Box, px: number) => fill({ x: b.x, y: b.y - (px + 3) * perPx, w: b.w, h: px * perPx }, () => 1);
}
const AXIS = mix(BACKGROUND, C.slate, 0.75);
const INK = C.bone;

// ── the spectrum ─────────────────────────────────────────────────────────────
const specAxes = line(3, AXIS, 1.1);
const specStrip = strip();
const specFill = area(null, 0.42);
const specLine = line(NS + 1, INK, 2, 0.2);

// ── the three weighings ──────────────────────────────────────────────────────
const weighings = CONE_NAMES.map((name, c) => ({
  axes: line(3, AXIS, 1.1),
  strip: strip(),
  /** The cone's own curve, and under it the spectrum times that curve. */
  cone: line(NS + 1, mix(BACKGROUND, CONE_COLORS[c]!, 0.6), 1.2, 0.1),
  fill: area(CONE_COLORS[c]!, 0.72),
  name: text(name, CONE_COLORS[c]!, 13.5, 'left', 'bottom'),
  value: text('', CONE_COLORS[c]!, 15, 'right', 'bottom'),
}));

// ── the space ────────────────────────────────────────────────────────────────
/** A point of the cube, as it lands on the page. */
function project(p: readonly [number, number, number]): [number, number] {
  const B = L.space;
  const x = p[0] - 0.5, y = p[1] - 0.5, z = p[2] - 0.5;
  const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
  const x1 = x * cy - y * sy, y1 = x * sy + y * cy;
  const scale = Math.min(B.w, B.h) / 1.78;
  return [B.x + B.w / 2 + x1 * scale, B.y + B.h / 2 + (z * Math.cos(state.pitch) - y1 * Math.sin(state.pitch)) * scale];
}
const P3 = (p: readonly [number, number, number], z = 0): Pt => [...project(p), z] as Pt;
const CUBE: [number, number, number][][] = [];
for (const a of [0, 1]) for (const b of [0, 1]) {
  CUBE.push([[0, a, b], [1, a, b]], [[a, 0, b], [a, 1, b]], [[a, b, 0], [a, b, 1]]);
}
const cubeLines = CUBE.map(() => line(2, mix(BACKGROUND, C.slate, 0.4), 1, -0.3));
const axisLines = CONE_COLORS.map((c) => line(2, c, 1.8, -0.1));
// The rays of single wavelengths, each in its own color, from the origin to the wall.
const rayList: { k: number; end: LMS }[] = [];
for (let k = 0; k <= NS; k++) {
  const end = pure(k);
  if (end) rayList.push({ k, end });
}
const rayColors: number[] = [];
for (const r of rayList) {
  const dim = BG.clone().lerp(HUE[r.k]!, 0.3), full = BG.clone().lerp(HUE[r.k]!, 0.85);
  rayColors.push(dim.r, dim.g, dim.b, full.r, full.g, full.b);
}
const rays = segments(new Array(rayList.length * 6).fill(0), rayColors, { width: 1.2 });
rays.position.z = -0.2;
rays.frustumCulled = false;
stage.add(rays);
// The curve their ends make on the wall.
const rim = line(rayList.length, mix(BACKGROUND, INK, 0.45), 1, -0.15);
// With a single wavelength: its own ray, drawn through to the wall.
const ownRay = line(2, INK, 2.2, 0.1);
// The point: reached by three steps, one along each axis, and drawn in its own color.
const steps = CONE_COLORS.map((c) => line(2, c, 2.4, 0.2));
const pointDot = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial());
const pointRing = new THREE.Mesh(new THREE.RingGeometry(9, 10.6, 40), flat(INK));
for (const m of [pointDot, pointRing]) {
  m.position.z = 0.4;
  stage.add(m);
}

// ── drawing ──────────────────────────────────────────────────────────────────
function draw(): void {
  const s = perPx;
  const spec = light();
  const lms = weigh(spec);

  // the spectrum
  const S = L.spectrum;
  setPolyline(specAxes, [[S.x, S.y + S.h, 0], [S.x, S.y, 0], [S.x + S.w, S.y, 0]]);
  specStrip(S, 7);
  specFill(S, (k) => spec[k]!);
  setPolyline(specLine, Array.from({ length: NS + 1 }, (_, k) => [toX(S, wavelength(k)), S.y + spec[k]! * S.h, 0] as Pt));

  // the three weighings
  weighings.forEach((w, c) => {
    const B = L.cones[c]!;
    setPolyline(w.axes, [[B.x, B.y + B.h, 0], [B.x, B.y, 0], [B.x + B.w, B.y, 0]]);
    w.strip(B, 4);
    const cone = CONES[c]!, peak = CONE_PEAK[c]!;
    const top = 0.92;
    setPolyline(w.cone, Array.from({ length: NS + 1 }, (_, k) => [toX(B, wavelength(k)), B.y + (cone[k]! / peak) * top * B.h, 0] as Pt));
    w.fill(B, (k) => ((spec[k]! * cone[k]!) / peak) * top);
    setText(w.value, lms[c]!.toFixed(2));
    w.name.position.set(B.x, B.y + B.h + 4 * s, 0.5);
    w.value.position.set(B.x + B.w, B.y + B.h + 4 * s, 0.5);
  });

  // the space
  CUBE.forEach((e, i) => setPolyline(cubeLines[i]!, [P3(e[0]!), P3(e[1]!)]));
  const O: [number, number, number] = [0, 0, 0];
  const ENDS: [number, number, number][] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  axisLines.forEach((l, c) => setPolyline(l, [P3(O), P3(ENDS[c]!)]));
  const o2 = project(O);
  const flatPos: number[] = [];
  const rimPts: Pt[] = [];
  for (const r of rayList) {
    const e = project(r.end);
    flatPos.push(o2[0], o2[1], 0, e[0], e[1], 0);
    rimPts.push([e[0], e[1], 0]);
  }
  (rays.geometry as LineSegmentsGeometry).setPositions(flatPos);
  setPolyline(rim, rimPts);
  {
    const k = Math.round(((state.nm - WL0) / (WL1 - WL0)) * NS);
    const end = state.mode === 'one wavelength' ? pure(k) : null;
    ownRay.visible = end !== null;
    if (end) {
      setPolyline(ownRay, [P3(O), P3(end)]);
      (ownRay.material as LineMaterial).color.copy(HUE[k]!);
    }
  }
  const path: [number, number, number][] = [O, [lms[0], 0, 0], [lms[0], lms[1], 0], [lms[0], lms[1], lms[2]]];
  steps.forEach((l, c) => setPolyline(l, [P3(path[c]!), P3(path[c + 1]!)]));
  const at = project(path[3]!);
  const { rgb } = xyzToDisplay(...adapt(measure(spec), WHITE));
  (pointDot.material as THREE.MeshBasicMaterial).color.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
  for (const m of [pointDot, pointRing]) {
    m.position.set(at[0], at[1], 0.4);
    m.scale.setScalar(s);
  }
}

function measureLayout(): void {
  const p = (cam.right - cam.left) / Math.max(stage.canvas.clientWidth, 1);
  if (Math.abs(p - perPx) > 1e-7) {
    perPx = p;
    dirty = true;
  }
  const k = 1080 / Math.max(stage.canvas.clientHeight, 1);
  for (const [l, w] of lines) (l.material as LineMaterial).linewidth = w * k;
  (rays.material as LineMaterial).linewidth = 1.1 * k;
  for (const [t, size] of texts) {
    const sz = size * perPx * (narrowLayout ? 0.88 : 1);
    if (Math.abs(t.fontSize - sz) > 1e-6) {
      t.fontSize = sz;
      t.sync();
    }
  }
}

// ── the hand: pull the spectrum, or turn the space ───────────────────────────
const canvas = stage.canvas;
canvas.style.touchAction = 'none';
function where(e: PointerEvent): { x: number; y: number } {
  const rc = canvas.getBoundingClientRect();
  return {
    x: cam.left + ((e.clientX - rc.left) / rc.width) * (cam.right - cam.left),
    y: cam.top - ((e.clientY - rc.top) / rc.height) * (cam.top - cam.bottom),
  };
}
const inside = (b: Box, p: { x: number; y: number }, pad = 12) => p.x >= b.x - pad * perPx && p.x <= b.x + b.w + pad * perPx && p.y >= b.y - pad * perPx && p.y <= b.y + b.h + pad * perPx;
let grab: null | { kind: 'spectrum'; from: Spectrum; nm: number } | { kind: 'space'; x: number; y: number; yaw: number; pitch: number } = null;
function pullSpectrum(p: { x: number; y: number }): void {
  const S = L.spectrum;
  const h = clamp((p.y - S.y) / S.h, 0, 1);
  if (state.mode === 'shape') {
    if (grab?.kind === 'spectrum') shaped = shape(grab.from, grab.nm, h);
  } else {
    state.nm = clamp(WL0 + ((p.x - S.x) / S.w) * (WL1 - WL0), WL0 + 8, WL1 - 8);
    state.height = Math.max(h, 0.05);
  }
  dirty = true;
}
canvas.addEventListener('pointerdown', (e) => {
  const p = where(e);
  if (inside(L.spectrum, p)) {
    const nm = clamp(WL0 + ((p.x - L.spectrum.x) / L.spectrum.w) * (WL1 - WL0), WL0 + 6, WL1 - 6);
    grab = { kind: 'spectrum', from: Float32Array.from(shaped), nm };
    pullSpectrum(p);
  } else if (inside(L.space, p, 0)) {
    grab = { kind: 'space', x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch };
  } else return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const p = where(e);
  if (!grab) {
    canvas.style.cursor = inside(L.spectrum, p) ? (state.mode === 'shape' ? 'ns-resize' : 'crosshair') : inside(L.space, p, 0) ? 'grab' : '';
    return;
  }
  if (grab.kind === 'spectrum') pullSpectrum(p);
  else {
    state.yaw = grab.yaw + (e.clientX - grab.x) * 0.008;
    state.pitch = clamp(grab.pitch + (e.clientY - grab.y) * 0.008, -0.25, 1.35);
    dirty = true;
  }
});
const release = () => {
  grab = null;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

// ── the bar ──────────────────────────────────────────────────────────────────
bar.chips(['shape', 'one wavelength'] as const, state.mode, (v) => {
  state.mode = v;
  dirty = true;
});

// ── layout ───────────────────────────────────────────────────────────────────
page.onLayout((aspect) => {
  narrowLayout = isTall(aspect);
  if (narrowLayout) {
    // Stacked: the spectrum, the three weighings side by side, the space.
    const W = 3.7, x0 = -W / 2;
    Object.assign(L.spectrum, { x: x0, y: 1.75, w: W, h: 1.25 });
    const cw = (W - 2 * 0.2) / 3;
    L.cones.forEach((b, c) => Object.assign(b, { x: x0 + c * (cw + 0.2), y: 0.45, w: cw, h: 0.72 }));
    Object.assign(L.space, { x: -1.6, y: -3.15, w: 3.2, h: 3.2 });
    stage.setContent(2.1, 3.45);
  } else {
    // A row: the spectrum, the three weighings one over another, the space.
    Object.assign(L.spectrum, { x: -4.55, y: -0.95, w: 3.0, h: 2.1 });
    L.cones.forEach((b, c) => Object.assign(b, { x: -1.05, y: 0.75 - c * 1.2, w: 2.0, h: 0.78 }));
    Object.assign(L.space, { x: 1.35, y: -1.85, w: 3.4, h: 3.4 });
    stage.setContent(4.85, 2.45);
  }
  dirty = true;
});

stage.frame(() => {
  measureLayout();
  if (dirty) {
    dirty = false;
    draw();
  }
});
stage.start();

(window as unknown as { __demo: unknown }).__demo = {
  state,
  numbers: () => weigh(light()),
  set: (patch: Partial<typeof state>) => {
    Object.assign(state, patch);
    dirty = true;
  },
  L,
};
