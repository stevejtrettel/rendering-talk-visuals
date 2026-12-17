/**
 * A grid against random samples.
 *
 *   The question     With the same number of samples, which lands closer to
 *                    the true average, a grid or random points, and what does
 *                    dimension do to each?
 *   What you change  The dimension (2, 4, 8, 16), the number of samples, and
 *                    the random set: throw it again as often as you like.
 *   What you read    The two answers against the true one, on one number
 *                    line: the grid's as a red mark, every random throw as a
 *                    blue dot. And under the grid, how many points per axis
 *                    the samples buy, written as a power.
 *   What you inspect The pile of blue dots: it narrows as samples are added
 *                    and does not care about the dimension. The red mark
 *                    moves in jumps, and in high dimension sits far off.
 *
 * The first build (2026-12-05) showed two error percentages and a log-log
 * plot of error against samples. Steve: "I don't understand the demo". It
 * never showed what was being measured. This one shows the answers themselves.
 *
 * Both squares estimate the same thing, the average of one smooth function
 * over a cube (see maths.ts; the true average is exactly 1). The squares show
 * the samples' shadow on two of the cube's axes, over the function's own
 * shadow. In 16 dimensions 65,536 samples are 2 to an axis and the whole grid
 * lands on four spots; with fewer it is one point, the middle of the cube.
 *
 * Words on the page: "grid" and "random" over the squares, "true average" on
 * the number line, and "dimension", "samples", "throw again" on the bar.
 * Numbers: each square's answer, the grid's size as a power (2^8 = 256; the
 * page's font has no raised 6, so the power is written with a caret), the
 * random set's size, and 0, 1, 2 on the line.
 *
 * The grid uses the largest full grid the samples buy (m^d <= n), so it often
 * uses fewer than the random set does: a grid cannot use the remainder. Its
 * answer is the exact grid sum.
 *
 * Changing the dimension or the number of samples clears the pile and throws
 * a few sets; "throw again" adds one, and holding it keeps adding.
 *
 * Gallery build of the talk's curse-of-dimension (demos/curse-of-dimension),
 * with the same integrand. Importance sampling, which the earlier monte-carlo
 * page included, is left out: a separate idea.
 *
 * Query: ?look=dark; ?d=2|4|8|16; ?n=<16..65536>; ?throws=<k> sets thrown at
 * the start.
 */

import * as THREE from 'three';
import { BACKGROUND, C, flat, mix } from '../_shell/style';
import { createPage, isTall, P } from '../_shell/house';
import { polyline, setPolyline, type Pt } from '@/lines';
import { label, setText } from '@/text';
import { g, G_MAX, gridEstimate, perAxis, throwRandom } from './maths';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';

const qs = new URLSearchParams(location.search);
const page = createPage({ title: 'A grid against random samples', caption: '' });
const { stage, bar } = page;
stage.duration = 1e6; // nothing here runs on the clock
const cam = stage.camera as THREE.OrthographicCamera;

// ── numbers ──────────────────────────────────────────────────────────────────
const DIMS = [2, 4, 8, 16] as const;
type Dim = (typeof DIMS)[number];
const N_MIN = 16, N_MAX = 65536;
/** The number line runs from 0 to this; the true average, 1, is its middle. */
const V_MAX = 2;
const MAX_THROWS = 240;
/** About this many function values are spent on the sets thrown when something changes. */
const OPENING_WORK = 1.2e6;
const GRID_COLOR = C.rust, RANDOM_COLOR = C.blue;
const SECONDARY = new THREE.Color(P.secondary).getHex();

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fromSlider = (s: number) => Math.round(N_MIN * (N_MAX / N_MIN) ** s);
const toSlider = (n: number) => Math.log(n / N_MIN) / Math.log(N_MAX / N_MIN);
const commas = (n: number) => n.toLocaleString('en-US');
/** An answer, to four places; far-off ones to three figures. */
const answer = (v: number) => (v >= 10 ? v.toPrecision(3) : v.toFixed(4));

const startD = Number(qs.get('d'));
const startN = Number(qs.get('n'));
const state = {
  d: (DIMS as readonly number[]).includes(startD) ? (startD as Dim) : (8 as Dim),
  n: qs.get('n') !== null && Number.isFinite(startN) ? clamp(Math.round(startN), N_MIN, N_MAX) : 4096,
};
let seed = 1;
/** The random answers thrown at this dimension and sample count; the last is the one drawn in the square. */
let throws: number[] = [];
const xy = new Float32Array(2 * N_MAX);
let dirty = true;

function throwSet(): void {
  throws.push(throwRandom(state.d, state.n, 0x9e3779b9 ^ (seed++ * 2654435761), xy));
  if (throws.length > MAX_THROWS) throws.shift();
  dirty = true;
}
/** After a change: start the pile again with as many sets as are cheap. */
function restart(): void {
  throws = [];
  const k = clamp(Math.floor(OPENING_WORK / (state.n * state.d)), 1, 24);
  for (let i = 0; i < k; i++) throwSet();
}

// ── layout ───────────────────────────────────────────────────────────────────
/** The two squares (lower left corner, side) and the number line (left end, length, room above it). */
const L = {
  grid: { x: -2.0, y: 0.1, s: 1.85 },
  random: { x: 0.15, y: 0.1, s: 1.85 },
  line: { x: -2.6, y: -1.9, w: 5.2, h: 1.15 },
};
let perPx = 0.005;
const vx = (v: number) => L.line.x + (clamp(v, 0, V_MAX) / V_MAX) * L.line.w;

// ── drawing helpers ──────────────────────────────────────────────────────────
const lines: [Line2, number][] = [];
/** A line whose weight is given in CSS pixels. */
function line(points: Pt[], color: number, cssWidth: number, z = 0): Line2 {
  const l = polyline(points, { color, width: 2 });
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

/** Round dots, sized in pixels of the drawing buffer. */
function dots(capacity: number, color: number) {
  const geom = new THREE.BufferGeometry();
  const pos = new Float32Array(capacity * 3);
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const c = new THREE.Color(color);
  const mat = new THREE.ShaderMaterial({
    uniforms: { size: { value: 4 }, color: { value: new THREE.Vector3(c.r, c.g, c.b) }, opacity: { value: 1 } },
    vertexShader: 'uniform float size; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size; }',
    fragmentShader: `uniform vec3 color; uniform float opacity; uniform float size;
      void main() {
        float r = length(gl_PointCoord - 0.5) * size;
        float a = clamp(0.5 * size - r + 0.5, 0.0, 1.0);
        if (a <= 0.0) discard;
        gl_FragColor = vec4(color, a * opacity);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const obj = new THREE.Points(geom, mat);
  obj.frustumCulled = false;
  stage.add(obj);
  return {
    obj,
    pos,
    set(count: number, cssDiameter: number, opacity: number, dpr: number) {
      (geom.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      geom.setDrawRange(0, count);
      mat.uniforms.size!.value = cssDiameter * dpr;
      mat.uniforms.opacity!.value = opacity;
    },
  };
}

// ── the two squares ──────────────────────────────────────────────────────────
// Each is shaded by the shadow of what is being averaged: with the other axes
// averaged away, g(x) g(y).
function shade(): THREE.Mesh {
  const K = 40;
  const geom = new THREE.PlaneGeometry(1, 1, K, K);
  geom.translate(0.5, 0.5, 0);
  const p = geom.attributes.position!;
  const col = new Float32Array(p.count * 3);
  const lo = new THREE.Color(BACKGROUND), hi = new THREE.Color(mix(BACKGROUND, C.slate, 0.42));
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = (g(p.getX(i)) * g(p.getY(i))) / (G_MAX * G_MAX);
    c.copy(lo).lerp(hi, t);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geom, flat(0xffffff, { vertexColors: true }));
  m.position.z = -0.3;
  stage.add(m);
  return m;
}
const unitSquare: Pt[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 0]];
const squares = (['grid', 'random'] as const).map((name) => {
  const color = name === 'grid' ? GRID_COLOR : RANDOM_COLOR;
  return {
    shade: shade(),
    frame: line(unitSquare, C.slate, 1.2, 0.05),
    dots: dots(N_MAX, color),
    title: text(name, color, 14, 'left', 'bottom'),
    /** This set's answer. */
    answer: text('', color, 15, 'right', 'bottom'),
    /** How many samples, under the square. */
    size: text('', SECONDARY, 13, 'left', 'top'),
  };
});

// ── the number line ──────────────────────────────────────────────────────────
const INK = C.bone;
const axis = line([[0, 0, 0], [1, 0, 0]], C.slate, 1.4, 0);
const TICKS = [0, 1, 2];
const tickMarks = TICKS.map(() => line([[0, 0, 0], [0, 1, 0]], C.slate, 1.2, 0));
const tickText = TICKS.map((v) => text(String(v), SECONDARY, 12, 'center', 'top'));
/** The true average: a line up from 1. */
const truth = line([[0, 0, 0], [0, 1, 0]], mix(BACKGROUND, INK, 0.7), 1.2, 0.02);
const truthText = text('true average', SECONDARY, 12.5, 'center', 'bottom');
/** The grid's answer: a mark on the line (an arrow at the end when it is off the line). */
const gridMark = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-6, -11, 0), new THREE.Vector3(6, -11, 0), new THREE.Vector3(0, 0, 0)]), flat(GRID_COLOR, { side: THREE.DoubleSide }));
gridMark.position.z = 0.3;
stage.add(gridMark);
const gridStem = line([[0, 0, 0], [0, 1, 0]], GRID_COLOR, 1.6, 0.25);
const gridOff = text('', GRID_COLOR, 13, 'right', 'top');
/** The random answers: a pile of dots, the latest one ringed. */
const pile = dots(MAX_THROWS, RANDOM_COLOR);
pile.obj.position.z = 0.2;
const latest = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.86, 28), flat(INK));
latest.position.z = 0.35;
stage.add(latest);

// ── drawing ──────────────────────────────────────────────────────────────────
function place(sq: (typeof squares)[number], box: { x: number; y: number; s: number }): void {
  for (const o of [sq.shade, sq.frame, sq.dots.obj]) {
    o.position.x = box.x;
    o.position.y = box.y;
    o.scale.set(box.s, box.s, 1);
  }
  sq.title.position.set(box.x, box.y + box.s + 5 * perPx, 0.5);
  sq.answer.position.set(box.x + box.s, box.y + box.s + 5 * perPx, 0.5);
  sq.size.position.set(box.x, box.y - 5 * perPx, 0.5);
}

function draw(): void {
  const dpr = stage.renderer.getDrawingBufferSize(new THREE.Vector2()).y / Math.max(stage.canvas.clientHeight, 1);
  const { d, n } = state;
  const m = perAxis(d, n);
  const gridAnswer = gridEstimate(d, m);
  const randomAnswer = throws[throws.length - 1] ?? 1;

  // the squares
  place(squares[0]!, L.grid);
  place(squares[1]!, L.random);
  const sidePx = L.grid.s / perPx;
  {
    const sq = squares[0]!;
    let k = 0;
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
      sq.dots.pos[k++] = (i + 0.5) / m;
      sq.dots.pos[k++] = (j + 0.5) / m;
      sq.dots.pos[k++] = 0.1;
    }
    sq.dots.set(m * m, clamp((0.42 * sidePx) / m, 1.3, 11), 1, dpr);
    setText(sq.answer, answer(gridAnswer));
    setText(sq.size, `${commas(m)}^${d} = ${commas(m ** d)}`);
  }
  {
    const sq = squares[1]!;
    for (let i = 0; i < n; i++) {
      sq.dots.pos[3 * i] = xy[2 * i]!;
      sq.dots.pos[3 * i + 1] = xy[2 * i + 1]!;
      sq.dots.pos[3 * i + 2] = 0.1;
    }
    sq.dots.set(n, clamp((0.5 * sidePx) / Math.sqrt(n), 1.3, 5), n > 8000 ? 0.55 : 0.9, dpr);
    setText(sq.answer, answer(randomAnswer));
    setText(sq.size, commas(n));
  }

  // the number line
  const B = L.line;
  const s = perPx;
  setPolyline(axis, [[B.x, B.y, 0], [B.x + B.w, B.y, 0]]);
  TICKS.forEach((v, i) => {
    setPolyline(tickMarks[i]!, [[vx(v), B.y, 0], [vx(v), B.y - 5 * s, 0]]);
    tickText[i]!.position.set(vx(v), B.y - 8 * s, 0.5);
  });
  setPolyline(truth, [[vx(1), B.y, 0], [vx(1), B.y + B.h, 0]]);
  truthText.position.set(vx(1), B.y + B.h + 4 * s, 0.5);

  // the grid's answer, hanging under the line so it never hides the pile
  const off = gridAnswer > V_MAX;
  const gx = vx(gridAnswer);
  gridMark.position.set(gx, B.y - 1.5 * s, 0.3);
  gridMark.scale.setScalar(s);
  gridMark.rotation.z = off ? -Math.PI / 2 : 0;
  if (off) gridMark.position.set(B.x + B.w + 12 * s, B.y - 30 * s, 0.3);
  setPolyline(gridStem, off ? [[B.x + B.w - 22 * s, B.y - 30 * s, 0], [B.x + B.w + 2 * s, B.y - 30 * s, 0]] : [[gx, B.y + B.h * 0.5, 0], [gx, B.y, 0]]);
  setText(gridOff, off ? answer(gridAnswer) : '');
  gridOff.position.set(B.x + B.w - 28 * s, B.y - 22 * s, 0.5);

  // The pile. Answers are sorted into bins one dot wide and stacked; the dot
  // shrinks until the tallest stack fits under the label.
  const roomPx = (B.h / s) * 0.92;
  let dia = 7;
  let stacks = new Map<number, number>();
  const where = new Array<[number, number]>(throws.length);
  for (; dia >= 2; dia -= 1) {
    stacks = new Map();
    let tallest = 0;
    throws.forEach((v, i) => {
      const bin = Math.round((vx(v) - B.x) / s / dia);
      const h = stacks.get(bin) ?? 0;
      stacks.set(bin, h + 1);
      where[i] = [bin, h];
      tallest = Math.max(tallest, h + 1);
    });
    if (tallest * dia <= roomPx) break;
  }
  dia = Math.max(dia, 2);
  const maxRows = Math.floor(roomPx / dia);
  throws.forEach((_, i) => {
    const [bin, h] = where[i]!;
    pile.pos.set([B.x + bin * dia * s, B.y + (Math.min(h, maxRows - 1) + 0.5) * dia * s + 2 * s, 0], i * 3);
  });
  pile.set(throws.length, dia - (dia > 3 ? 1 : 0.3), 0.85, dpr);
  latest.visible = throws.length > 0;
  if (throws.length) {
    const i = throws.length - 1;
    latest.position.set(pile.pos[i * 3]!, pile.pos[i * 3 + 1]!, 0.35);
    latest.scale.setScalar(Math.max(dia, 4) * s);
  }
}

function measure(): void {
  const p = (cam.right - cam.left) / Math.max(stage.canvas.clientWidth, 1);
  if (Math.abs(p - perPx) > 1e-7) {
    perPx = p;
    dirty = true;
  }
  const k = 1080 / Math.max(stage.canvas.clientHeight, 1);
  for (const [l, w] of lines) (l.material as LineMaterial).linewidth = w * k;
  for (const [t, size] of texts) {
    const sz = size * perPx;
    if (Math.abs(t.fontSize - sz) > 1e-6) {
      t.fontSize = sz;
      t.sync();
    }
  }
}

// ── controls ─────────────────────────────────────────────────────────────────
{
  const name = document.createElement('span');
  name.className = 'g-label';
  name.textContent = 'dimension';
  bar.el.appendChild(name);
}
bar.chips(DIMS.map(String) as string[], String(state.d), (v) => {
  state.d = Number(v) as Dim;
  restart();
});
bar.sep();
const samples = bar.slider('samples', { min: 0, max: 1, step: 0.001, value: toSlider(state.n), format: (v) => commas(fromSlider(v)) }, (v) => {
  state.n = fromSlider(v);
  restart();
});
(samples.el.querySelector('.g-value') as HTMLElement).style.minWidth = '3.8em';
bar.sep();
{
  // One press throws one set; holding the button keeps throwing.
  const b = document.createElement('button');
  b.className = 'g-chip';
  b.type = 'button';
  b.textContent = 'throw again';
  let timer = 0;
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };
  b.addEventListener('pointerdown', () => {
    throwSet();
    stop();
    timer = window.setInterval(throwSet, 90);
  });
  for (const e of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(e, stop);
  b.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') throwSet();
  });
  bar.el.appendChild(b);
}

// ── layout ───────────────────────────────────────────────────────────────────
page.onLayout((aspect) => {
  if (isTall(aspect)) {
    Object.assign(L.grid, { x: -1.72, y: 0.55, s: 1.6 });
    Object.assign(L.random, { x: 0.12, y: 0.55, s: 1.6 });
    Object.assign(L.line, { x: -1.72, y: -1.85, w: 3.44, h: 1.25 });
    stage.setContent(1.95, 3.0);
  } else {
    Object.assign(L.grid, { x: -2.05, y: -0.1, s: 1.9 });
    Object.assign(L.random, { x: 0.15, y: -0.1, s: 1.9 });
    Object.assign(L.line, { x: -2.6, y: -2.05, w: 5.2, h: 1.05 });
    stage.setContent(3.3, 2.7);
  }
  dirty = true;
});

stage.frame(() => {
  measure();
  if (dirty) {
    dirty = false;
    draw();
  }
});

restart();
{
  const k = Number(qs.get('throws'));
  if (qs.get('throws') !== null && Number.isFinite(k)) {
    throws = [];
    for (let i = 0; i < clamp(k, 1, MAX_THROWS); i++) throwSet();
  }
}
stage.start();

(window as unknown as { __demo: unknown }).__demo = {
  state,
  throwSet,
  restart,
  get throws() { return throws; },
  gridAnswer: () => gridEstimate(state.d, perAxis(state.d, state.n)),
  perAxis: () => perAxis(state.d, state.n),
  L,
};
