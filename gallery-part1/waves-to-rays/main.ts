/**
 * From waves to rays: the short-wavelength limit, by hand.
 *
 * Gallery build of the talk's wave-to-ray (demos/wave-to-ray, Steve
 * 2026-10-29). A beam leaves an aperture, bounces off a flat mirror and is
 * folded back and focused by a concave one. The picture is a wave calculation
 * (Huygens–Kirchhoff with physical optics on each mirror, exactly as in the
 * talk demo; see its header for the derivation and the gain constant that keeps
 * brightness independent of λ). The slider is the wavelength: long on the left,
 * where there is no beam, only interference; short on the right, where the beam
 * gathers and the focus contracts onto a caustic. The shortest wavelength is
 * the smallest the screen can draw without moiré (see LAMBDA_FLOOR). The rays
 * ray optics predicts come up only from their button (Steve, 2026-12-03); they
 * are computed separately and never feed the field.
 *
 * Interactive additions over the talk demo: the lamp can be dragged (it always
 * aims at the flat mirror's centre), the view toggles between the time-averaged
 * brightness and the wave itself (the field's real part, travelling), and the
 * rays can be laid over the field at any wavelength. The field is computed over
 * the whole visible window, so the picture fills any shape of screen.
 *
 * Display: brightness is shown linearly (the talk used I^0.55, which lifts the
 * faint scatter off the mirror rims into a haze across the whole window; on a
 * full-bleed page that haze read as a brown wash). ?gamma= and ?exp= override.
 *
 * Query: ?look=dark (the intended look), ?s=<0..1> (slider position, stops play),
 * ?view=wave, ?rays=1.
 */

import * as THREE from 'three';
import { C, PAPER } from '../_shell/style';
import { createPage, P } from '../_shell/house';
import { polyline, setPolyline } from '@/lines';

const qs = new URLSearchParams(location.search);
const page = createPage({ title: 'From waves to rays', caption: '' });
const { stage, bar, drag } = page;
stage.duration = 1e6; // the page keeps its own clock
// the scene (lamp, both mirrors, the focus) spans x ∈ [−5.5, 3.2], y ∈ [−1.6, 2.9]: centre on it
const CX = -1.15, CY = 0.65;
stage.camera.position.set(CX, CY, 10);
stage.camera.lookAt(CX, CY, 0);
stage.setContent(4.95, 2.55);

// ── geometry (the talk demo's, unchanged) ────────────────────────────────────
interface Vec { x: number; y: number }
const v = (x: number, y: number): Vec => ({ x, y });
const fromAngle = (deg: number): Vec => v(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180));
const add = (a: Vec, b: Vec, s = 1): Vec => v(a.x + b.x * s, a.y + b.y * s);
const sub = (a: Vec, b: Vec): Vec => v(a.x - b.x, a.y - b.y);
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
const len = (a: Vec): number => Math.hypot(a.x, a.y);
const unit = (a: Vec): Vec => { const m = len(a) || 1; return v(a.x / m, a.y / m); };
const perp = (a: Vec): Vec => v(-a.y, a.x);

const SOURCE = { center: v(-4.55, 1.75), axis: fromAngle(-24), halfLen: 1.1, waist: 0.42 };

type Mirror =
  | { kind: 'flat'; mid: Vec; dir: Vec; half: number; normal: Vec }
  | { kind: 'arc'; c: Vec; r: number; a0: number; a1: number };
function flatMirror(mid: Vec, faceAngle: number, half: number): Mirror {
  const dir = fromAngle(faceAngle);
  return { kind: 'flat', mid, dir, half, normal: perp(dir) };
}
const MIRRORS: Mirror[] = [
  flatMirror(v(1.29, -0.85), 18, 1.15),
  { kind: 'arc', c: v(-0.104, 0.135), r: 3.4, a0: (13 * Math.PI) / 180, a1: (47 * Math.PI) / 180 },
];
const AIM = (MIRRORS[0] as { mid: Vec }).mid;
const mirrorLength = (m: Mirror) => (m.kind === 'flat' ? 2 * m.half : m.r * (m.a1 - m.a0));
function mirrorAt(m: Mirror, s: number): { p: Vec; n: Vec } {
  if (m.kind === 'flat') return { p: add(m.mid, m.dir, (s * 2 - 1) * m.half), n: m.normal };
  const a = m.a0 + (m.a1 - m.a0) * s;
  const n = v(Math.cos(a), Math.sin(a));
  return { p: add(m.c, n, m.r), n: v(-n.x, -n.y) };
}
function mirrorPoly(m: Mirror, n = 24): Vec[] {
  if (m.kind === 'flat') return [add(m.mid, m.dir, -m.half), add(m.mid, m.dir, m.half)];
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) pts.push(mirrorAt(m, i / n).p);
  return pts;
}
const POLYS = MIRRORS.map((m) => mirrorPoly(m));
const BLOCKERS: { a: Vec; b: Vec; owner: number }[] = [];
MIRRORS.forEach((m, i) => {
  const poly = mirrorPoly(m, 3);
  for (let j = 0; j + 1 < poly.length; j++) BLOCKERS.push({ a: poly[j], b: poly[j + 1], owner: i });
});
function blocked(a: Vec, b: Vec, skip0: number, skip1: number): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  for (let k = 0; k < POLYS.length; k++) {
    if (k === skip0 || k === skip1) continue;
    const poly = POLYS[k];
    for (let i = 0; i + 1 < poly.length; i++) {
      const p = poly[i], q = poly[i + 1];
      const ex = q.x - p.x, ey = q.y - p.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const rx = p.x - a.x, ry = p.y - a.y;
      const t = (rx * ey - ry * ex) / den, u = (rx * dy - ry * dx) / den;
      if (t > 1e-4 && t < 1 - 1e-4 && u > 0 && u < 1) return true;
    }
  }
  return false;
}

// ── the scenery: mirrors and the lamp's jaws ─────────────────────────────────
const INK = PAPER ? 0x6b6b6b : C.slate;
for (const m of MIRRORS) {
  const poly = mirrorPoly(m, 40);
  // a thin slab behind the reflecting face, so the mirror reads as a solid
  const back = poly.map((p, i) => add(p, mirrorAt(m, i / (poly.length - 1)).n, -0.14));
  const pos: number[] = [], idx: number[] = [];
  poly.forEach((p, i) => {
    pos.push(p.x, p.y, -0.02, back[i].x, back[i].y, -0.02);
    if (i + 1 < poly.length) { const j = 2 * i; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const slab = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: PAPER ? 0xddd9d2 : C.slateDeep }));
  slab.renderOrder = 6;
  stage.add(slab);
  const face = polyline(poly.map((p) => [p.x, p.y, 0] as [number, number, number]), { color: INK, width: 4 });
  face.renderOrder = 7;
  stage.add(face);
}
const jaws = [0, 1].map(() => {
  const l = polyline([[0, 0, 0], [0, 0, 0]], { color: INK, width: 7 });
  l.renderOrder = 7;
  stage.add(l);
  return l;
});
function placeJaws(): void {
  const t = perp(SOURCE.axis);
  [1, -1].forEach((sign, i) => {
    const end = add(SOURCE.center, t, sign * SOURCE.halfLen);
    const far = add(end, t, sign * 0.9);
    setPolyline(jaws[i], [[end.x, end.y, 0], [far.x, far.y, 0]]);
  });
}

// ── the wave field ───────────────────────────────────────────────────────────
const MAX_SRC = 1600;
const srcData = new Float32Array(MAX_SRC * 2 * 4);
const srcTex = new THREE.DataTexture(srcData, MAX_SRC, 2, THREE.RGBAFormat, THREE.FloatType);
srcTex.minFilter = THREE.NearestFilter;
srcTex.magFilter = THREE.NearestFilter;
srcTex.needsUpdate = true;

// zero brightness is the page itself, so the field runs to the window's edge
const bgLin = new THREE.Color(PAPER ? 0xf7f5f0 : 0x1e1d1b); // three converts hex to linear
const FIELD_FRAG = /* glsl */ `
  precision highp float;
  layout(location = 0) out vec4 fragColor;
  uniform sampler2D uSrc;
  uniform int uCount;
  uniform float uK;
  uniform vec2 uMin;
  uniform vec2 uMax;
  uniform float uExposure;
  uniform float uPhase;
  uniform int uMode;   // 0 = brightness (time average), 1 = the wave (real part, travelling)
  uniform int uSS;
  uniform vec2 uTexel;
  uniform vec3 uBg;
  uniform float uGamma;
  uniform vec4 uBlock[8];
  uniform float uBlockOwner[8];
  uniform int uBlockCount;
  varying vec2 vUv;

  bool shadowed(vec2 a, vec2 p, float owner) {
    vec2 d = p - a;
    for (int i = 0; i < uBlockCount; i++) {
      if (abs(uBlockOwner[i] - owner) < 0.5) continue;
      vec4 s = uBlock[i];
      vec2 e = s.zw - s.xy;
      float den = d.x * e.y - d.y * e.x;
      if (abs(den) < 1e-9) continue;
      vec2 r = s.xy - a;
      float t = (r.x * e.y - r.y * e.x) / den;
      float u = (r.x * d.y - r.y * d.x) / den;
      if (t > 1e-3 && t < 0.999 && u > 0.0 && u < 1.0) return true;
    }
    return false;
  }

  vec2 fieldAt(vec2 p) {
    vec2 acc = vec2(0.0);
    for (int i = 0; i < uCount; i++) {
      vec4 a = texelFetch(uSrc, ivec2(i, 0), 0);
      vec4 b = texelFetch(uSrc, ivec2(i, 1), 0);
      vec2 d = p - a.xy;
      float r = length(d);
      if (r < 2e-3) continue;
      float ob = dot(d / r, a.zw);
      if (ob <= 0.0) continue;
      if (shadowed(a.xy, p, b.z)) continue;
      float ph = uK * r + uPhase;
      float s = sin(ph), c = cos(ph);
      acc += (ob / sqrt(r)) * vec2(b.x * c - b.y * s, b.x * s + b.y * c);
    }
    return acc;
  }

  // the page's ground through ember and ochre to bone
  vec3 hot(float t) {
    t = clamp(t, 0.0, 1.0);
    vec3 c0 = uBg;
    vec3 c1 = vec3(0.22, 0.10, 0.05);
    vec3 c2 = vec3(0.54, 0.42, 0.13);
    vec3 c3 = vec3(0.83, 0.65, 0.25);
    vec3 c4 = vec3(0.95, 0.93, 0.86);
    if (t < 0.25) return mix(c0, c1, t / 0.25);
    if (t < 0.5) return mix(c1, c2, (t - 0.25) / 0.25);
    if (t < 0.75) return mix(c2, c3, (t - 0.5) / 0.25);
    return mix(c3, c4, (t - 0.75) / 0.25);
  }

  void main() {
    vec2 p0 = mix(uMin, uMax, vUv);
    float n = float(uSS);
    if (uMode == 1) {
      vec2 acc = vec2(0.0);
      for (int sy = 0; sy < uSS; sy++) for (int sx = 0; sx < uSS; sx++) {
        vec2 off = (vec2(float(sx), float(sy)) + 0.5) / n - 0.5;
        acc += fieldAt(p0 + off * uTexel);
      }
      float re = acc.x * uExposure / (n * n);
      vec3 warm = vec3(0.83, 0.65, 0.25);
      vec3 cool = vec3(0.30, 0.51, 0.68);
      vec3 col = mix(uBg, re > 0.0 ? warm : cool, min(abs(re), 1.0));
      fragColor = vec4(col, 1.0);
      return;
    }
    float acc = 0.0;
    for (int sy = 0; sy < uSS; sy++) for (int sx = 0; sx < uSS; sx++) {
      vec2 off = (vec2(float(sx), float(sy)) + 0.5) / n - 0.5;
      vec2 u = fieldAt(p0 + off * uTexel);
      acc += dot(u, u);
    }
    float I = acc / (n * n) * uExposure;
    fragColor = vec4(hot(pow(I, uGamma)), 1.0);
  }
`;

const fieldMat = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  uniforms: {
    uSrc: { value: srcTex },
    uCount: { value: 0 },
    uK: { value: 1 },
    uMin: { value: new THREE.Vector2() },
    uMax: { value: new THREE.Vector2() },
    uExposure: { value: Number(qs.get('exp') ?? 0.8) },
    uPhase: { value: 0 },
    uMode: { value: 0 },
    uSS: { value: 2 },
    uTexel: { value: new THREE.Vector2() },
    uGamma: { value: Number(qs.get('gamma') ?? 1.0) },
    uBg: { value: new THREE.Vector3(bgLin.r, bgLin.g, bgLin.b) },
    uBlock: { value: Array.from({ length: 8 }, (_, i) => (i < BLOCKERS.length ? new THREE.Vector4(BLOCKERS[i].a.x, BLOCKERS[i].a.y, BLOCKERS[i].b.x, BLOCKERS[i].b.y) : new THREE.Vector4())) },
    uBlockOwner: { value: Float32Array.from({ length: 8 }, (_, i) => (i < BLOCKERS.length ? BLOCKERS[i].owner : -99)) },
    uBlockCount: { value: Math.min(8, BLOCKERS.length) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: FIELD_FRAG,
});
const fieldScene = new THREE.Scene();
const fieldCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
fieldScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fieldMat));
const target = new THREE.WebGLRenderTarget(64, 64, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
const screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: target.texture, transparent: true }));
screen.position.z = -1;
stage.add(screen);

// ── building the sources (the talk demo's physical optics) ───────────────────
interface Src { x: number; y: number; nx: number; ny: number; re: number; im: number }
interface Stage { mirror: number; srcs: Src[] }
const sampleCount = (length: number, lambda: number) => Math.max(24, Math.min(700, Math.ceil(length / (lambda * 0.4))));
function incident(q: Vec, n: Vec, stages: Stage[], self: number, k: number): { re: number; im: number; dir: Vec } {
  let re = 0, im = 0, dx = 0, dy = 0;
  for (const st of stages) for (const s of st.srcs) {
    const ex = q.x - s.x, ey = q.y - s.y;
    const r = Math.hypot(ex, ey);
    if (r < 1e-3) continue;
    const ob = (ex * s.nx + ey * s.ny) / r;
    if (ob <= 0) continue;
    if (blocked(v(s.x, s.y), q, st.mirror, self)) continue;
    const ph = k * r, c = Math.cos(ph), sn = Math.sin(ph), w = ob / Math.sqrt(r);
    const cre = w * (s.re * c - s.im * sn), cim = w * (s.re * sn + s.im * c);
    re += cre; im += cim;
    const mag = Math.hypot(cre, cim);
    dx += (mag * ex) / r; dy += (mag * ey) / r;
  }
  const m = Math.hypot(dx, dy);
  return { re, im, dir: m > 1e-12 ? v(dx / m, dy / m) : v(-n.x, -n.y) };
}
function stageGain(k: number): { re: number; im: number } {
  const g = Math.sqrt(k / (2 * Math.PI));
  return { re: g * Math.cos((3 * Math.PI) / 4), im: g * Math.sin((3 * Math.PI) / 4) };
}
function buildStages(lambda: number): Stage[] {
  const k = (2 * Math.PI) / lambda, g = stageGain(k);
  const stages: Stage[] = [];
  const t = perp(SOURCE.axis);
  const nAp = sampleCount(2 * SOURCE.halfLen, lambda), dsAp = (2 * SOURCE.halfLen) / nAp;
  const ap: Src[] = [];
  for (let i = 0; i < nAp; i++) {
    const s = -SOURCE.halfLen + (i + 0.5) * dsAp;
    const p = add(SOURCE.center, t, s);
    const a = Math.exp(-(s * s) / (SOURCE.waist * SOURCE.waist)) * dsAp;
    ap.push({ x: p.x, y: p.y, nx: SOURCE.axis.x, ny: SOURCE.axis.y, re: a * g.re, im: a * g.im });
  }
  stages.push({ mirror: -1, srcs: ap });
  MIRRORS.forEach((m, mi) => {
    const L = mirrorLength(m), nM = sampleCount(L, lambda), ds = L / nM;
    const srcs: Src[] = [];
    for (let i = 0; i < nM; i++) {
      const { p, n } = mirrorAt(m, (i + 0.5) / nM);
      const inc = incident(p, n, stages, mi, k);
      const w = Math.max(0, -dot(inc.dir, n)) * ds;
      if (w <= 0) continue;
      srcs.push({ x: p.x, y: p.y, nx: n.x, ny: n.y, re: w * (inc.re * g.re - inc.im * g.im), im: w * (inc.re * g.im + inc.im * g.re) });
    }
    stages.push({ mirror: mi, srcs });
  });
  return stages;
}
function packSources(stages: Stage[]): number {
  let i = 0;
  for (const st of stages) for (const s of st.srcs) {
    if (i >= MAX_SRC) break;
    const a = i * 4, b = (MAX_SRC + i) * 4;
    srcData[a] = s.x; srcData[a + 1] = s.y; srcData[a + 2] = s.nx; srcData[a + 3] = s.ny;
    srcData[b] = s.re; srcData[b + 1] = s.im; srcData[b + 2] = st.mirror;
    i++;
  }
  srcTex.needsUpdate = true;
  return i;
}

// ── the rays ray optics predicts ─────────────────────────────────────────────
const RAY_COUNT = 9, RAY_POINTS = 5, RAY_ALPHA = 0.8, RAY_SPREAD = 0.85;
const rayLines = Array.from({ length: RAY_COUNT }, () => {
  const l = polyline(Array.from({ length: RAY_POINTS }, () => [0, 0, 0] as [number, number, number]), { color: C.bone, width: 2, opacity: RAY_ALPHA });
  l.renderOrder = 8;
  stage.add(l);
  return l;
});
function hitMirror(o: Vec, d: Vec, skip: number): { t: number; p: Vec; n: Vec; index: number } | null {
  let best: { t: number; p: Vec; n: Vec; index: number } | null = null;
  MIRRORS.forEach((m, mi) => {
    if (mi === skip) return;
    if (m.kind === 'flat') {
      const a = add(m.mid, m.dir, -m.half), ex = m.dir.x * 2 * m.half, ey = m.dir.y * 2 * m.half;
      const den = d.x * ey - d.y * ex;
      if (Math.abs(den) < 1e-12) return;
      const rx = a.x - o.x, ry = a.y - o.y;
      const t = (rx * ey - ry * ex) / den, u = (rx * d.y - ry * d.x) / den;
      if (t <= 1e-4 || u < 0 || u > 1 || (best && t >= best.t)) return;
      best = { t, p: add(o, d, t), n: m.normal, index: mi };
    } else {
      const ox = o.x - m.c.x, oy = o.y - m.c.y;
      const b = ox * d.x + oy * d.y, cq = ox * ox + oy * oy - m.r * m.r, disc = b * b - cq;
      if (disc < 0) return;
      const sq = Math.sqrt(disc);
      for (const t of [-b - sq, -b + sq]) {
        if (t <= 1e-4) continue;
        const p = add(o, d, t);
        const ang = Math.atan2(p.y - m.c.y, p.x - m.c.x);
        if (ang < m.a0 || ang > m.a1 || (best && t >= best.t)) continue;
        const rad = unit(sub(p, m.c));
        best = { t, p, n: v(-rad.x, -rad.y), index: mi };
      }
    }
  });
  return best;
}
const view = { x0: -5, x1: 5, y0: -3, y1: 3 };
function traceRay(start: Vec, dir: Vec, out: [number, number, number][]): void {
  let o = start, d = dir, skip = -1, i = 1;
  out[0] = [o.x, o.y, 0];
  for (; i < RAY_POINTS; i++) {
    const hit = hitMirror(o, d, skip);
    if (!hit || i === RAY_POINTS - 1) {
      // on out past the edge of the window
      const tx = d.x > 1e-9 ? (view.x1 + 1 - o.x) / d.x : d.x < -1e-9 ? (view.x0 - 1 - o.x) / d.x : 1e9;
      const ty = d.y > 1e-9 ? (view.y1 + 1 - o.y) / d.y : d.y < -1e-9 ? (view.y0 - 1 - o.y) / d.y : 1e9;
      const e = add(o, d, Math.max(0, Math.min(tx, ty)));
      out[i] = [e.x, e.y, 0];
      i++;
      break;
    }
    out[i] = [hit.p.x, hit.p.y, 0];
    const c = dot(d, hit.n);
    d = unit(v(d.x - 2 * c * hit.n.x, d.y - 2 * c * hit.n.y));
    o = hit.p;
    skip = hit.index;
  }
  for (; i < RAY_POINTS; i++) out[i] = out[i - 1];
}
const rayPts = Array.from({ length: RAY_COUNT }, () => Array.from({ length: RAY_POINTS }, () => [0, 0, 0] as [number, number, number]));
function placeRays(): void {
  const tan = perp(SOURCE.axis);
  for (let i = 0; i < RAY_COUNT; i++) {
    const s = ((i / (RAY_COUNT - 1)) * 2 - 1) * SOURCE.waist * RAY_SPREAD;
    traceRay(add(SOURCE.center, tan, s), SOURCE.axis, rayPts[i]);
    setPolyline(rayLines[i], rayPts[i]);
  }
}

// ── state ────────────────────────────────────────────────────────────────────
// The slider s runs left to right, longest wavelength to shortest, on a log scale
// (equal steps are equal factors in λ). The shortest is set by the screen: the
// field is rendered into a fixed pixel budget, and interference fringes (λ/2
// apart) closer than three of its pixels alias into moiré, so λ stops at six
// pixels, or at the talk's 0.035, whichever is larger.
const LAMBDA_MAX = 1.2, LAMBDA_FLOOR = 0.035, PIXELS_PER_LAMBDA = 6;
const FIELD_BUDGET = 0.9e6; // pixels in the field render
let lambdaMin = 0.06;
const lambdaOf = (s: number) => LAMBDA_MAX * Math.pow(lambdaMin / LAMBDA_MAX, s);
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
const state = {
  s: qs.has('s') ? Math.min(1, Math.max(0, Number(qs.get('s')))) : 0.12,
  playing: !qs.has('s'),
  view: (qs.get('view') === 'wave' ? 'wave' : 'brightness') as 'brightness' | 'wave',
  rays: qs.get('rays') === '1',
};

// ── controls ─────────────────────────────────────────────────────────────────
const play = document.createElement('button');
play.className = 'g-chip';
play.setAttribute('aria-label', 'play');
play.style.minWidth = '2.2em';
const syncPlay = () => { play.textContent = state.playing ? '❚❚' : '▶'; };
play.onclick = () => { state.playing = !state.playing; if (state.playing) clock = phaseFor(state.s); syncPlay(); };
bar.el.appendChild(play);
syncPlay();
const fmt = (s: number) => `λ = ${lambdaOf(s).toFixed(s < 0.4 ? 2 : 3)}`;
const slider = bar.slider('wavelength', { min: 0, max: 1, step: 0.001, value: state.s, format: fmt }, (s) => {
  state.s = s;
  state.playing = false;
  syncPlay();
  dirty = true;
});
bar.sep();
const viewCtl = bar.chips<'brightness' | 'wave'>(['brightness', 'wave'], state.view, (vw) => { state.view = vw; viewCtl.show(vw); dirty = true; });
bar.sep();
bar.toggle('rays', state.rays, (on) => { state.rays = on; });

// drag the lamp; it keeps aiming at the flat mirror
drag.add({
  get: () => [SOURCE.center.x, SOURCE.center.y, 0],
  set: (p) => {
    SOURCE.center = v(Math.max(view.x0 + 0.4, Math.min(-1.6, p.x)), Math.max(-0.2, Math.min(view.y1 - 0.3, p.y)));
    SOURCE.axis = unit(sub(AIM, SOURCE.center));
    lampMoved = true;
  },
  pick: 34,
});
SOURCE.axis = unit(sub(AIM, SOURCE.center));

// ── the cycle when playing: shorten the wavelength, hold at the shortest, go back
const DOWN = 14, HOLD_SHORT = 3, UP = 6, HOLD_LONG = 1.5;
const PERIOD = DOWN + HOLD_SHORT + UP + HOLD_LONG;
function sAt(c: number): number {
  const p = c % PERIOD;
  if (p < DOWN) return p / DOWN;
  if (p < DOWN + HOLD_SHORT) return 1;
  if (p < DOWN + HOLD_SHORT + UP) return 1 - smooth((p - DOWN - HOLD_SHORT) / UP);
  return 0;
}
const phaseFor = (s: number) => s * DOWN;
let clock = phaseFor(state.s);

// ── frame ────────────────────────────────────────────────────────────────────
let dirty = true, lampMoved = true, lastLambda = -1, count = 0, still = 0;
let waveTime = 0;
const bufSize = new THREE.Vector2();
const cam = stage.camera as THREE.OrthographicCamera;

stage.frame((_t, dt) => {
  if (state.playing) {
    clock += dt;
    const s = sAt(clock);
    if (Math.abs(s - state.s) > 1e-5) { state.s = s; slider.show(s); dirty = true; }
  }
  // the visible box, so the field fills the window whatever its shape, and the
  // render size, which sets the shortest wavelength the screen can show
  view.x0 = CX + cam.left; view.x1 = CX + cam.right; view.y0 = CY + cam.bottom; view.y1 = CY + cam.top;
  stage.renderer.getDrawingBufferSize(bufSize);
  const res = Math.min(1, Math.sqrt(FIELD_BUDGET / Math.max(1, bufSize.x * bufSize.y)));
  const fw = Math.max(64, Math.round(bufSize.x * res)), fh = Math.max(36, Math.round(bufSize.y * res));
  const lm = Math.max(LAMBDA_FLOOR, (PIXELS_PER_LAMBDA * (view.x1 - view.x0)) / fw);
  if (Math.abs(lm - lambdaMin) > 1e-6) { lambdaMin = lm; slider.show(state.s); }
  const lambda = lambdaOf(state.s);
  const moving = state.playing || drag.dragging;

  if (lampMoved || Math.abs(lambda - lastLambda) > 1e-9) {
    const st = buildStages(lambda);
    count = packSources(st);
    lastLambda = lambda;
    placeJaws();
    lampMoved = false;
    dirty = true;
  }

  screen.scale.set(view.x1 - view.x0, view.y1 - view.y0, 1);
  screen.position.set((view.x0 + view.x1) / 2, (view.y0 + view.y1) / 2, -1);

  // the rays only when asked for
  placeRays();
  rayLines.forEach((l) => { l.visible = state.rays; });

  if (state.view === 'wave') { waveTime += dt; dirty = true; }
  // one sample a pixel while things move, four once they stop
  still = moving || state.view === 'wave' ? 0 : still + 1;
  if (!dirty && still !== 8) return;
  const fine = still >= 8;

  if (target.width !== fw || target.height !== fh) target.setSize(fw, fh);
  const u = fieldMat.uniforms;
  u.uCount.value = count;
  u.uK.value = (2 * Math.PI) / lambda;
  u.uMode.value = state.view === 'wave' ? 1 : 0;
  u.uSS.value = fine ? 2 : 1;
  u.uPhase.value = state.view === 'wave' ? -waveTime * 2 * Math.PI * 0.6 : 0;
  u.uMin.value.set(view.x0, view.y0);
  u.uMax.value.set(view.x1, view.y1);
  u.uTexel.value.set((view.x1 - view.x0) / fw, (view.y1 - view.y0) / fh);
  const prev = stage.renderer.getRenderTarget();
  stage.renderer.setRenderTarget(target);
  stage.renderer.render(fieldScene, fieldCam);
  stage.renderer.setRenderTarget(prev);
  dirty = false;
});

void P;
stage.start();
