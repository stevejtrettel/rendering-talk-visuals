/**
 * Metamers.
 *
 *   The question     How can two different surfaces be exactly the same
 *                    color, and when do they stop being?
 *   What you do      1. Set up: shape the surface's reflectance curve, and
 *                       choose two lamps.
 *                    2. Design a metamer under lamp 1: pull the same curve in
 *                       "metamer" mode, where every pull is held to what
 *                       lamp 1 cannot see.
 *                    3. View it under lamp 2.
 *   What you read    One row per lamp, left to right: the lamp's spectrum, the
 *                    light that reaches the eye from each of the two surfaces,
 *                    and the color of each, side by side, with the three
 *                    numbers the eye gets. Under lamp 1 the two lights differ
 *                    and the colors do not. Under lamp 2 both do.
 *
 * The order of work is Steve's (2026-12-05): "we obviously need to see the
 * spectra (and maybe design or customise the spectra we are working with), and
 * then ... design metamers by grabbing the spectrum and changing it, and then
 * view them under light source 2". Lamps are picked from a list, not drawn.
 * Nothing but the surface and its metamer is drawn on the reflectance plot:
 * the lamps have plots of their own ("don't draw the spectra on the same graph
 * as the metamer, it was overwhelmingly confusing").
 *
 * Two earlier builds failed on opposite sides: one drew the eye's three
 * weighting curves and a lamp spectrum faintly behind the reflectance curve
 * ("so many curves"), the next drew nothing but the curve and two swatches
 * ("not enough information"). The eye's three weightings are still not shown:
 * they belong to a separate page on color space.
 *
 * Words on the page: the two lamps' names over their rows; "shape",
 * "metamer", "lamp 1", "lamp 2" on the bar. Numbers: two triples per row.
 *
 * The mathematics is exact (maths.ts, _shell/spectra.ts): under lamp 1 the
 * three numbers of the metamer equal the surface's. Changing lamp 1 keeps as
 * much of the metamer as the new lamp cannot see. Shaping the surface carries
 * the metamer's difference along with it. While a pull is held back because
 * some part of the curve has reached the top or bottom of what a surface can
 * do, a dot marks that part.
 *
 * Query: ?look=dark; ?surface=sage|fruit|bottle|slate; ?lamp1= and ?lamp2=
 * daylight|incandescent|fluorescent|LED; ?mode=shape|metamer;
 * ?pull=nm:height,... applies metamer pulls at the start (for screenshots).
 */

import * as THREE from 'three';
import { BACKGROUND, C, flat, mix } from '../_shell/style';
import { createPage, isTall, P } from '../_shell/house';
import { polyline, setPolyline, type Pt } from '@/lines';
import { label, setText } from '@/text';
import { xyzToDisplay } from '@/response';
import { NS, WL0, WL1, wavelength, RESP, measureUnder, adapt, zeros, type Spectrum, type XYZ } from '../_shell/spectra';
import { through, pull, tidy, shape, seenUnder, LAMPS, LOW, type LampName } from './maths';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';

const qs = new URLSearchParams(location.search);
const page = createPage({ title: 'Metamers', caption: '' });
const { stage, bar } = page;
stage.duration = 1e6; // nothing here runs on the clock
const cam = stage.camera as THREE.OrthographicCamera;

// ── the surfaces and lamps ───────────────────────────────────────────────────
const SURFACES = {
  sage: [0.36, 0.33, 0.34, 0.46, 0.6, 0.55, 0.42, 0.38, 0.37],
  fruit: [0.09, 0.07, 0.07, 0.08, 0.14, 0.46, 0.82, 0.9, 0.9],
  bottle: [0.14, 0.19, 0.34, 0.55, 0.62, 0.44, 0.19, 0.13, 0.12],
  slate: [0.5, 0.52, 0.5, 0.47, 0.45, 0.44, 0.44, 0.45, 0.46],
} as const;
type Surface = keyof typeof SURFACES;
const LAMP_NAMES = Object.keys(LAMPS) as LampName[];
const ONE = zeros().fill(1);
const WHITE = Object.fromEntries(LAMP_NAMES.map((n) => [n, measureUnder(LAMPS[n], ONE)])) as Record<LampName, XYZ>;
const SECONDARY = new THREE.Color(P.secondary).getHex();
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

const pick = <T extends string>(v: string | null, among: readonly T[], d: T): T => (among.includes(v as T) ? (v as T) : d);
const state = {
  surface: pick(qs.get('surface'), Object.keys(SURFACES) as Surface[], 'sage'),
  lamps: [pick(qs.get('lamp1'), LAMP_NAMES, 'daylight'), pick(qs.get('lamp2'), LAMP_NAMES, 'fluorescent')] as [LampName, LampName],
  mode: pick(qs.get('mode'), ['shape', 'metamer'] as const, 'metamer'),
};
/** The surface, and the metamer of it being designed. */
let base: Spectrum = through(SURFACES[state.surface]);
let mine: Spectrum = Float32Array.from(base);
/** What lamp 1 sees: the metamer may not change these. */
let seen = seenUnder(LAMPS[state.lamps[0]]);
/** While a pull is held: the two curves as they were, and the wavelength grabbed. */
let hold: { base: Spectrum; mine: Spectrum; nm: number } | null = null;
/** The sample that stopped the last pull short, or -1. */
let stuck = -1;
let dirty = true;

function pullTo(nm: number, height: number): void {
  const wanted = clamp(height, LOW, 1);
  const k0 = Math.round(((nm - WL0) / (WL1 - WL0)) * NS);
  stuck = -1;
  if (state.mode === 'shape') {
    // The surface moves, and the metamer's difference from it rides along.
    const b0 = hold ? hold.base : base, m0 = hold ? hold.mine : mine;
    const b1 = shape(b0, nm, wanted);
    const m1 = zeros();
    for (let k = 0; k <= NS; k++) m1[k] = b1[k]! + (m0[k]! - b0[k]!);
    base = b1;
    mine = tidy(base, m1, seen);
  } else {
    const next = tidy(base, pull(hold ? hold.mine : mine, nm, wanted, seen), seen);
    // Held back? Then mark the part of the curve that is against a limit.
    if (Math.abs(next[k0]! - wanted) > 0.01) {
      let best = Infinity;
      for (let k = 0; k <= NS; k++) {
        const gap = Math.min(next[k]! - LOW, 1 - next[k]!);
        if (gap < best) {
          best = gap;
          stuck = k;
        }
      }
      if (best > 0.004) stuck = -1;
    }
    mine = next;
  }
  dirty = true;
}
function choose(s: Surface): void {
  state.surface = s;
  base = through(SURFACES[s]);
  mine = Float32Array.from(base);
  hold = null;
  stuck = -1;
  dirty = true;
}
function setLamp(i: 0 | 1, name: LampName): void {
  state.lamps[i] = name;
  if (i === 0) {
    seen = seenUnder(LAMPS[name]);
    mine = tidy(base, mine, seen);
  }
  dirty = true;
}

// ── layout ───────────────────────────────────────────────────────────────────
type Box = { x: number; y: number; w: number; h: number };
const L = {
  surface: { x: -3.3, y: 0.75, w: 6.6, h: 1.9 } as Box,
  rows: [0, 1].map(() => ({ lamp: { x: 0, y: 0, w: 1, h: 1 } as Box, light: { x: 0, y: 0, w: 1, h: 1 } as Box, swatch: { x: 0, y: 0, w: 1, h: 1 } as Box })),
};
let perPx = 0.005;
let narrow = false;
const toX = (b: Box, nm: number) => b.x + ((nm - WL0) / (WL1 - WL0)) * b.w;
const curve = (b: Box, s: Spectrum, by?: Spectrum): Pt[] => Array.from({ length: NS + 1 }, (_, k) => [toX(b, wavelength(k)), b.y + s[k]! * (by ? by[k]! : 1) * b.h, 0] as Pt);

// ── drawing helpers ──────────────────────────────────────────────────────────
const lines: [Line2, number][] = [];
function line(n: number, color: number, cssWidth: number, z = 0, dashed = false): Line2 {
  const l = polyline(Array.from({ length: n }, () => [0, 0, 0] as Pt), { color, width: 2, dashed, dashSize: 0.06, gapSize: 0.045 });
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
/** A strip of the colors of the wavelengths, to stand for a plot's horizontal axis. */
const STRIP_COLORS = (() => {
  const col = new Float32Array((NS + 1) * 2 * 3);
  const c = new THREE.Color();
  for (let k = 0; k <= NS; k++) {
    const { rgb } = xyzToDisplay(RESP[0]![k]!, RESP[1]![k]!, RESP[2]![k]!);
    c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
    col.set([c.r, c.g, c.b], k * 3);
    col.set([c.r, c.g, c.b], (NS + 1 + k) * 3);
  }
  return col;
})();
function strip(): THREE.Mesh {
  const geom = new THREE.PlaneGeometry(1, 1, NS, 1);
  geom.translate(0.5, 0.5, 0);
  // PlaneGeometry lists its top row of vertices, then its bottom row.
  geom.setAttribute('color', new THREE.BufferAttribute(STRIP_COLORS, 3));
  const m = new THREE.Mesh(geom, flat(0xffffff, { vertexColors: true }));
  m.position.z = -0.1;
  stage.add(m);
  return m;
}
const AXIS = mix(BACKGROUND, C.slate, 0.75);
/** A plot's furniture: an L of axes and the wavelength strip under it. */
function furniture() {
  return { axes: line(3, AXIS, 1.1), strip: strip() };
}
function placeFurniture(f: ReturnType<typeof furniture>, b: Box, stripPx: number): void {
  setPolyline(f.axes, [[b.x, b.y + b.h, 0], [b.x, b.y, 0], [b.x + b.w, b.y, 0]]);
  f.strip.position.set(b.x, b.y - (stripPx + 3) * perPx, -0.1);
  f.strip.scale.set(b.w, stripPx * perPx, 1);
}

// ── the surface plot: the surface, and its metamer ───────────────────────────
const INK = C.bone, DIM = mix(BACKGROUND, C.bone, 0.55);
const surfaceBox = furniture();
const baseLine = line(NS + 1, DIM, 1.4, 0.1, true);
const mineLine = line(NS + 1, INK, 2, 0.2);
const grip = new THREE.Mesh(new THREE.CircleGeometry(5, 24), flat(INK));
const stuckDot = new THREE.Mesh(new THREE.CircleGeometry(4.5, 24), flat(C.ochre));
for (const m of [grip, stuckDot]) {
  m.position.z = 0.4;
  m.visible = false;
  stage.add(m);
}

// ── one row per lamp: the lamp, the light reaching the eye, the colors ──────
const unit = () => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0.5, 0.5, 0);
  return g;
};
const rows = [0, 1].map(() => ({
  name: text('', SECONDARY, 14, 'left', 'bottom'),
  lampBox: furniture(),
  lampLine: line(NS + 1, C.ochre, 1.6, 0.1),
  lightBox: furniture(),
  lightBase: line(NS + 1, DIM, 1.3, 0.1, true),
  lightMine: line(NS + 1, INK, 1.7, 0.2),
  halves: [0, 1].map(() => {
    const m = new THREE.Mesh(unit(), new THREE.MeshBasicMaterial());
    stage.add(m);
    return m;
  }),
  numbers: [text('', SECONDARY, 12, 'left', 'top'), text('', SECONDARY, 12, 'right', 'top')],
}));
const triple = (v: XYZ) => v.map((x) => x.toFixed(3)).join('  ');

// ── drawing ──────────────────────────────────────────────────────────────────
function draw(): void {
  const s = perPx;
  const B = L.surface;
  placeFurniture(surfaceBox, B, 7);
  setPolyline(baseLine, curve(B, base));
  setPolyline(mineLine, curve(B, mine));
  grip.visible = hold !== null;
  if (hold) {
    const k = Math.round(((hold.nm - WL0) / (WL1 - WL0)) * NS);
    grip.position.set(toX(B, hold.nm), B.y + mine[k]! * B.h, 0.4);
    grip.scale.setScalar(s);
  }
  stuckDot.visible = hold !== null && stuck >= 0;
  if (stuck >= 0) {
    stuckDot.position.set(toX(B, wavelength(stuck)), B.y + mine[stuck]! * B.h, 0.4);
    stuckDot.scale.setScalar(s);
  }

  rows.forEach((row, i) => {
    const R = L.rows[i]!;
    const name = state.lamps[i]!;
    const lamp = LAMPS[name];
    setText(row.name, name);
    row.name.position.set(R.lamp.x, R.lamp.y + R.lamp.h + 5 * s, 0.5);
    placeFurniture(row.lampBox, R.lamp, 5);
    setPolyline(row.lampLine, curve({ ...R.lamp, h: R.lamp.h * 0.94 }, lamp));
    placeFurniture(row.lightBox, R.light, 5);
    const lightBox = { ...R.light, h: R.light.h * 0.94 };
    setPolyline(row.lightBase, curve(lightBox, base, lamp));
    setPolyline(row.lightMine, curve(lightBox, mine, lamp));
    [base, mine].forEach((surf, j) => {
      const v = measureUnder(lamp, surf);
      const m = row.halves[j]!;
      m.position.set(R.swatch.x + (j * R.swatch.w) / 2, R.swatch.y, 0);
      m.scale.set(R.swatch.w / 2, R.swatch.h, 1);
      const { rgb } = xyzToDisplay(...adapt(v, WHITE[name]));
      (m.material as THREE.MeshBasicMaterial).color.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
      setText(row.numbers[j]!, triple(v));
    });
    row.numbers[0]!.position.set(R.swatch.x, R.swatch.y - 5 * s, 0.5);
    // On a phone the two triples do not fit on one line: the metamer's goes on a second.
    row.numbers[1]!.position.set(R.swatch.x + R.swatch.w, R.swatch.y - (narrow ? 19 : 5) * s, 0.5);
  });
}

function measureLayout(): void {
  const p = (cam.right - cam.left) / Math.max(stage.canvas.clientWidth, 1);
  if (Math.abs(p - perPx) > 1e-7) {
    perPx = p;
    dirty = true;
  }
  const k = 1080 / Math.max(stage.canvas.clientHeight, 1);
  for (const [l, w] of lines) (l.material as LineMaterial).linewidth = w * k;
  for (const [t, size] of texts) {
    const sz = size * perPx * (narrow ? 0.85 : 1);
    if (Math.abs(t.fontSize - sz) > 1e-6) {
      t.fontSize = sz;
      t.sync();
    }
  }
}

// ── pulling the curve ────────────────────────────────────────────────────────
const canvas = stage.canvas;
canvas.style.touchAction = 'none';
function at(e: PointerEvent): { nm: number; r: number; inside: boolean } {
  const rc = canvas.getBoundingClientRect();
  const x = cam.left + ((e.clientX - rc.left) / rc.width) * (cam.right - cam.left);
  const y = cam.top - ((e.clientY - rc.top) / rc.height) * (cam.top - cam.bottom);
  const B = L.surface;
  const pad = 12 * perPx;
  return {
    nm: WL0 + ((x - B.x) / B.w) * (WL1 - WL0),
    r: (y - B.y) / B.h,
    inside: x >= B.x - pad && x <= B.x + B.w + pad && y >= B.y - pad && y <= B.y + B.h + pad,
  };
}
canvas.addEventListener('pointerdown', (e) => {
  const p = at(e);
  if (!p.inside) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  // Keep a little off the ends, where half the pull would fall outside the band.
  hold = { base: Float32Array.from(base), mine: Float32Array.from(mine), nm: clamp(p.nm, WL0 + 6, WL1 - 6) };
  pullTo(hold.nm, p.r);
});
canvas.addEventListener('pointermove', (e) => {
  const p = at(e);
  if (!hold) {
    canvas.style.cursor = p.inside ? 'ns-resize' : '';
    return;
  }
  pullTo(hold.nm, p.r);
});
const release = () => {
  hold = null;
  stuck = -1;
  dirty = true;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

// ── the bar ──────────────────────────────────────────────────────────────────
{
  const css = document.createElement('style');
  css.textContent = `.m-dot { width: 24px; height: 24px; border-radius: 50%; border: 2px solid transparent; padding: 0; cursor: pointer; background-clip: padding-box; box-shadow: 0 0 0 1px ${P.border}; flex: none; }
    .m-dot:hover { box-shadow: 0 0 0 1px ${P.secondary}; }
    .m-select { font: inherit; color: ${P.ink}; background: none; border: 1px solid ${P.border}; border-radius: 999px; padding: 4px 8px; cursor: pointer; }
    .m-select option { color: #222; }
    .m-group { display: flex; align-items: center; gap: 6px; }`;
  document.head.appendChild(css);
  // Four surfaces to start from, shown as their colors in daylight.
  const dotsGroup = document.createElement('div');
  dotsGroup.className = 'm-group';
  (Object.keys(SURFACES) as Surface[]).forEach((name) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'm-dot';
    b.setAttribute('aria-label', name);
    const { rgb } = xyzToDisplay(...adapt(measureUnder(LAMPS.daylight, through(SURFACES[name])), WHITE.daylight));
    b.style.backgroundColor = `rgb(${rgb.map((v) => Math.round(v * 255)).join(',')})`;
    b.addEventListener('click', () => choose(name));
    dotsGroup.appendChild(b);
  });
  bar.el.appendChild(dotsGroup);
  bar.sep();
  // What a pull on the curve does.
  bar.chips(['shape', 'metamer'] as const, state.mode, (v) => {
    state.mode = v;
  });
  bar.sep();
  ([0, 1] as const).forEach((i) => {
    const wrap = document.createElement('label');
    wrap.className = 'g-ctl';
    const name = document.createElement('span');
    name.className = 'g-label';
    name.textContent = `lamp ${i + 1}`;
    const sel = document.createElement('select');
    sel.className = 'm-select';
    for (const n of LAMP_NAMES) {
      const o = document.createElement('option');
      o.value = n;
      o.textContent = n;
      sel.appendChild(o);
    }
    sel.value = state.lamps[i];
    sel.addEventListener('change', () => setLamp(i, sel.value as LampName));
    wrap.append(name, sel);
    bar.el.appendChild(wrap);
  });
}

// ── layout ───────────────────────────────────────────────────────────────────
page.onLayout((aspect) => {
  narrow = isTall(aspect);
  // The surface on top; under it one row per lamp: lamp, light, colors.
  const W = narrow ? 3.7 : 6.6;
  const x0 = -W / 2;
  const rowH = narrow ? 0.95 : 1.0;
  const top = narrow ? 2.55 : 2.45;
  const surfH = narrow ? 1.75 : 1.6;
  Object.assign(L.surface, { x: x0, y: top - surfH, w: W, h: surfH });
  const gap = narrow ? 0.2 : 0.4;
  const widths = narrow ? [0.95, 1.3, 1.05] : [1.9, 2.3, 1.6];
  let y = top - surfH - (narrow ? 0.75 : 0.7);
  L.rows.forEach((R) => {
    y -= rowH;
    let x = x0;
    Object.assign(R.lamp, { x, y, w: widths[0]!, h: rowH });
    x += widths[0]! + gap;
    Object.assign(R.light, { x, y, w: widths[1]!, h: rowH });
    x += widths[1]! + gap;
    Object.assign(R.swatch, { x, y, w: widths[2]!, h: rowH });
    y -= narrow ? 0.85 : 0.65;
  });
  stage.setContent(W / 2 + 0.25, narrow ? 3.3 : 2.95);
  dirty = true;
});

stage.frame(() => {
  measureLayout();
  if (dirty) {
    dirty = false;
    draw();
  }
});

{
  const mode = state.mode;
  state.mode = 'metamer';
  for (const part of (qs.get('pull') ?? '').split(',')) {
    const [nm, h] = part.split(':').map(Number);
    if (Number.isFinite(nm) && Number.isFinite(h)) pullTo(nm!, h!);
  }
  state.mode = mode;
  stuck = -1;
}
stage.start();

(window as unknown as { __demo: unknown }).__demo = {
  state,
  pullTo,
  choose,
  setLamp,
  numbers: () => state.lamps.map((n) => [measureUnder(LAMPS[n], base), measureUnder(LAMPS[n], mine)]),
  L,
};
