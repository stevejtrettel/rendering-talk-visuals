/**
 * Reflection is a critical point.
 *
 *   The question     Why does light bounce at equal angles?
 *   What you change  Drag the bounce point along the mirror. The two ends A
 *                    and B can be dragged too, and one slider bends the
 *                    mirror.
 *   What you read    The path length A -> mirror -> B, plotted against where
 *                    the bounce point sits, with the current point and its
 *                    tangent on the graph; and the two angles the path makes
 *                    with the mirror's normal. The angles agree exactly where
 *                    the graph is flat, and nowhere else.
 *
 * Few words on the page (Steve, 2026-12-04): the letters A and B, "path
 * length" with its number, and "bend" on the bar. Each angle's number sits
 * beside its own arc in the arc's colour; the tangent line is the slope, and
 * it, the arcs and the two numbers turn ochre together where the graph is
 * flat.
 *
 * Gallery build of the talk's fermat-critical (demos/fermat-critical). The
 * mathematics is that demo's, unchanged: with the ends fixed and one bounce,
 * the only freedom is the position t of the bounce point P(t) on the mirror,
 * and the path length is an ordinary function of it,
 *
 *   l(t) = |P(t) - A| + |B - P(t)|,   l'(t) = (dA + dB) . P'(t),
 *
 * with dA, dB the unit vectors from A and from B to P. l' = 0 says dA + dB has
 * no part along the mirror, which is the law of reflection. Nothing about
 * reflection is assumed anywhere: the angles are measured from the drawn path.
 *
 * Nothing here plays by itself. The talk clip swept the bounce point on a
 * timer; here the person does it. The bounce point catches on a flat spot of
 * the graph when it is dragged within a few pixels of one (the spots are the
 * bisected roots of l', not found from the angles), and a path found that way
 * stays drawn. Bent, the mirror has three such paths, and the middle one is
 * the longest of its neighbours, not the shortest: critical, not least. The
 * talk clip's glass mode (Snell's law, the same derivative) is left out: one
 * idea to a page.
 *
 * The graph sits beside the picture in a wide window. In a tall one it sits
 * under the picture on the same horizontal scale, so the point on the graph
 * is directly below the bounce point.
 *
 * Query: ?look=dark; ?p=<-2.4..2.4> bounce point; ?bend=<0..1.6>;
 * ?a=x,y and ?b=x,y the ends; ?found=1 marks every flat spot as found.
 */

import * as THREE from 'three';
import { BACKGROUND, C, flat, mix } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline, type Pt } from '@/lines';
import { label, setText, fixed } from '@/text';

const qs = new URLSearchParams(location.search);
const page = createPage({ title: 'Reflection is a critical point', caption: '' });
const { stage, bar, drag } = page;
stage.duration = 1e6; // nothing here runs on the clock

// ── the scene, in its own coordinates (the talk demo's) ──────────────────────
/** The stretch of mirror the bounce point may visit; also the graph's x-axis. */
const T0 = -2.4, T1 = 2.4;
/** How much mirror is drawn. */
const TD0 = -3.05, TD1 = 2.95;
const SAMPLES = 240;
const MAX_CRIT = 7;
const MY = -1.5, AMP = 0.28, FREQ = 2.3, PHASE = -0.6;
/** Where the ends may be dragged: clear of the mirror at any bend, and inside the picture. */
const END_X: [number, number] = [-2.75, 2.65];
const END_Y: [number, number] = [-0.55, 1.7];
/** The bounce point catches on a flat spot of the graph from this far away. */
const CATCH = 0.07;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const pair = (s: string | null, d: [number, number]): [number, number] => {
  const v = (s ?? '').split(',').map(Number);
  return v.length === 2 && v.every(Number.isFinite) ? [clamp(v[0]!, END_X[0], END_X[1]), clamp(v[1]!, END_Y[0], END_Y[1])] : d;
};
const num = (s: string | null, d: number, a: number, b: number) => (s !== null && Number.isFinite(Number(s)) ? clamp(Number(s), a, b) : d);

const state = {
  t: num(qs.get('p'), -0.6, T0, T1),
  bend: num(qs.get('bend'), 0, 0, 1.6),
  A: pair(qs.get('a'), [-1.5, 1.5]),
  B: pair(qs.get('b'), [1.6, 1.25]),
};

const M = (t: number) => MY + state.bend * AMP * Math.sin(FREQ * t + PHASE);
const dM = (t: number) => state.bend * AMP * FREQ * Math.cos(FREQ * t + PHASE);

/** The path length: the one function this page is about. */
function pathLength(t: number): number {
  const py = M(t);
  return Math.hypot(t - state.A[0], py - state.A[1]) + Math.hypot(state.B[0] - t, state.B[1] - py);
}
/** Its derivative in closed form: (dA + dB) . P'. */
function dPathLength(t: number): number {
  const py = M(t), ty = dM(t);
  const ax = t - state.A[0], ay = py - state.A[1];
  const bx = t - state.B[0], by = py - state.B[1];
  return (ax + ay * ty) / Math.hypot(ax, ay) + (bx + by * ty) / Math.hypot(bx, by);
}
/** Sign changes of l', bracketed on a fine scan and then bisected. */
function criticalPoints(): number[] {
  const out: number[] = [];
  const N = 2000;
  let prev = dPathLength(T0);
  for (let i = 1; i <= N && out.length < MAX_CRIT; i++) {
    const t = T0 + ((T1 - T0) * i) / N;
    const cur = dPathLength(t);
    if (prev * cur < 0) {
      let lo = T0 + ((T1 - T0) * (i - 1)) / N, hi = t;
      for (let k = 0; k < 60; k++) {
        const mid = (lo + hi) / 2;
        if (dPathLength(lo) * dPathLength(mid) <= 0) hi = mid;
        else lo = mid;
      }
      out.push((lo + hi) / 2);
    }
    prev = cur;
  }
  return out;
}

// ── layout: where the picture and the graph sit in the window ────────────────
const L = { gs: 0.92, px: -2.55, py: -0.3, x0: 1.0, x1: 5.0, y0: -1.55, y1: 1.15, tall: false, text: 0.2 };
const gx = (x: number) => L.px + x * L.gs;
const gy = (y: number) => L.py + y * L.gs;
const qx = (t: number) => L.x0 + ((t - T0) / (T1 - T0)) * (L.x1 - L.x0);
let lMin = 0, lMax = 1;
const qy = (l: number) => L.y0 + ((l - lMin) / (lMax - lMin)) * (L.y1 - L.y0);

// ── things drawn ─────────────────────────────────────────────────────────────
const blank = (n: number): Pt[] => Array.from({ length: n }, () => [0, 0, 0] as Pt);
const dot = (color: number, r: number, z: number) => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28), flat(color));
  m.position.z = z;
  stage.add(m);
  return m;
};
/** A ring round a point that can be dragged. */
const ring = (color: number, r: number) => {
  const pts: Pt[] = [];
  for (let i = 0; i <= 40; i++) pts.push([r * Math.cos((i / 40) * 2 * Math.PI), r * Math.sin((i / 40) * 2 * Math.PI), 0]);
  const l = polyline(pts, { color, width: 2 });
  l.position.z = 0.32;
  stage.add(l);
  return l;
};
const INK = C.bone;
const FOUND = mix(BACKGROUND, C.ochre, 0.6);

// the mirror: its reflecting face, and a thin slab behind it so it reads as a solid
const mirror = polyline(blank(SAMPLES + 1), { color: C.slate, width: 5 });
mirror.position.z = 0.05;
const slabGeom = new THREE.BufferGeometry();
const slabPos = new Float32Array((SAMPLES + 1) * 2 * 3);
slabGeom.setAttribute('position', new THREE.BufferAttribute(slabPos, 3));
{
  const idx: number[] = [];
  for (let i = 0; i < SAMPLES; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  slabGeom.setIndex(idx);
}
const slab = new THREE.Mesh(slabGeom, flat(C.slateDeep, { side: THREE.DoubleSide }));
slab.position.z = -0.2;
stage.add(slab, mirror);

// paths already found, and the one under the hand
const foundPaths = Array.from({ length: MAX_CRIT }, () => {
  const l = polyline(blank(3), { color: FOUND, width: 2.4 });
  l.position.z = 0.1;
  l.visible = false;
  stage.add(l);
  return l;
});
const path = polyline(blank(3), { color: INK, width: 3 });
path.position.z = 0.2;
const normal = polyline(blank(2), { color: C.slate, width: 2, dashed: true, dashSize: 0.09, gapSize: 0.07 });
normal.position.z = 0.15;
stage.add(path, normal);
const ARC_N = 28;
const arc = (color: number) => {
  const l = polyline(blank(ARC_N + 1), { color, width: 3.4 });
  l.position.z = 0.25;
  stage.add(l);
  return l;
};
const arcIn = arc(C.blue), arcOut = arc(C.moss);

const markA = dot(C.ochre, 0.085, 0.3), markB = dot(INK, 0.085, 0.3), markP = dot(INK, 0.075, 0.35);
const ringA = ring(C.ochre, 0.17), ringB = ring(INK, 0.17), ringP = ring(INK, 0.17);
const nameA = label('A', { size: 0.24, color: C.ochre, anchorX: 'center' });
const nameB = label('B', { size: 0.24, color: INK, anchorX: 'center' });
// each angle's number, beside its own arc and in its colour
const readIn = label('', { size: 0.2, color: C.blue, anchorX: 'center', anchorY: 'middle' });
const readOut = label('', { size: 0.2, color: C.moss, anchorX: 'center', anchorY: 'middle' });
// a rim of the page's colour round each number, so a found path behind it does not run through the digits
for (const t of [readIn, readOut]) Object.assign(t as unknown as Record<string, unknown>, { outlineWidth: '22%', outlineColor: BACKGROUND, outlineOpacity: 1 });
stage.add(nameA, nameB, readIn, readOut);

// the graph
const axes = polyline(blank(3), { color: C.slate, width: 2.4 });
const curve = polyline(blank(SAMPLES + 1), { color: INK, width: 3.5 });
curve.position.z = 0.1;
const critMarks = Array.from({ length: MAX_CRIT }, () => {
  const stem = polyline(blank(2), { color: C.ochreDeep, width: 1.6, dashed: true, dashSize: 0.1, gapSize: 0.08 });
  const d = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), flat(C.ochre));
  stem.visible = d.visible = false;
  stage.add(stem, d);
  return { stem, d };
});
const tangent = polyline(blank(2), { color: C.rust, width: 3.2 });
tangent.position.z = 0.25;
const graphDot = dot(INK, 0.075, 0.3);
const ringG = ring(INK, 0.17);
/** Tall layout only: the point on the graph is directly under the bounce point. */
const plumb = polyline(blank(2), { color: C.slate, width: 1.4, dashed: true, dashSize: 0.07, gapSize: 0.07 });
stage.add(axes, curve, tangent, plumb);
// the graph's only words, with the one number it plots
const graphTitle = label('path length', { size: 0.2, color: INK });
stage.add(graphTitle);

// ── recomputed when the mirror, the ends or the layout change ────────────────
let crit: number[] = [];
const found = new Set<number>();
let shapeDirty = true;

function rebuild(): void {
  shapeDirty = false;
  const mp: Pt[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = TD0 + ((TD1 - TD0) * i) / SAMPLES;
    const x = gx(t), y = gy(M(t));
    mp.push([x, y, 0]);
    slabPos.set([x, y, 0, x, y - 0.13 * L.gs, 0], i * 6);
  }
  setPolyline(mirror, mp);
  slabGeom.attributes.position!.needsUpdate = true;
  slabGeom.computeBoundingSphere();

  const vals: number[] = [];
  lMin = Infinity;
  lMax = -Infinity;
  for (let i = 0; i <= SAMPLES; i++) {
    const v = pathLength(T0 + ((T1 - T0) * i) / SAMPLES);
    vals.push(v);
    lMin = Math.min(lMin, v);
    lMax = Math.max(lMax, v);
  }
  const pad = 0.08 * (lMax - lMin || 1);
  lMin -= pad;
  lMax += pad;
  setPolyline(curve, vals.map((v, i) => [qx(T0 + ((T1 - T0) * i) / SAMPLES), qy(v), 0] as Pt));
  setPolyline(axes, [[L.x0, L.y1, 0], [L.x0, L.y0, 0], [L.x1, L.y0, 0]]);
}

/** The mirror or an end moved: the flat spots are somewhere else now. */
function reshape(): void {
  crit = criticalPoints();
  found.clear();
  if (qs.get('found') === '1') crit.forEach((_, i) => found.add(i));
  shapeDirty = true;
}

/** Put the bounce point at t; it catches on a flat spot of the graph nearby. */
function moveTo(t: number, catches = true): void {
  t = clamp(t, T0, T1);
  if (catches) {
    let best = -1;
    crit.forEach((c, i) => {
      if (Math.abs(c - t) < CATCH && (best < 0 || Math.abs(c - t) < Math.abs(crit[best]! - t))) best = i;
    });
    if (best >= 0) {
      t = crit[best]!;
      found.add(best);
    }
  }
  state.t = t;
}

const angleBetween = (ux: number, uy: number, vx: number, vy: number) => (Math.acos(clamp(ux * vx + uy * vy, -1, 1)) * 180) / Math.PI;
function setArc(line: ReturnType<typeof polyline>, cx: number, cy: number, a0: number, a1: number, r: number): void {
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const pts: Pt[] = [];
  for (let i = 0; i <= ARC_N; i++) pts.push([cx + r * Math.cos(a0 + (d * i) / ARC_N), cy + r * Math.sin(a0 + (d * i) / ARC_N), 0]);
  setPolyline(line, pts);
}
const tint = (t: ReturnType<typeof label>, color: number) => {
  (t as unknown as { color: number }).color = color;
};
const lineColor = (l: ReturnType<typeof polyline>, color: number) => (l.material as unknown as { color: THREE.Color }).color.setHex(color);

const wrap = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay;
  const u = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(px - ax - u * dx, py - ay - u * dy);
};
/**
 * Where an angle's number goes: beside its own arc, as near to it as it can
 * sit without touching the path, the normal, the arcs, the mirror or the
 * other number. Candidate spots are tried on a few rings round the bounce
 * point and the nearest clear one wins, so the number follows its arc as the
 * path moves and steps aside when a line would run through it. `faint` are
 * the paths already found: better avoided, but not at the cost of leaving
 * the arc's side.
 * `own` is the signed angle from the normal to this number's leg.
 */
const lastSpot: { in: [number, number] | null; out: [number, number] | null } = { in: null, out: null };
function placeNumber(
  which: 'in' | 'out',
  own: number,
  wx: number,
  wy: number,
  nAng: number,
  lines: [number, number, number, number][],
  faint: [number, number, number, number][],
  other: [number, number] | null,
): [number, number] {
  const hw = 1.1 * L.text, hh = 0.5 * L.text;
  const R = 0.52 * L.gs;
  const rArc = which === 'in' ? R : 0.8 * R;
  const mx = wx + rArc * Math.cos(nAng + own / 2), my = wy + rArc * Math.sin(nAng + own / 2);
  // the mirror near the bounce point, as a polyline in the window's coordinates
  const mir: number[] = [];
  let mirTop = -Infinity;
  for (let i = 0; i <= 40; i++) {
    const s = clamp(state.t - 1.7 + (3.4 * i) / 40, TD0, TD1);
    mir.push(gx(s), gy(M(s)));
    mirTop = Math.max(mirTop, gy(M(s)));
  }
  /** Does the segment a-b pass through the box centred (cx, cy) with half-sizes (w, h)? Liang-Barsky. */
  const crosses = (cx: number, cy: number, w: number, h: number, ax: number, ay: number, bx: number, by: number): boolean => {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    const edges: [number, number][] = [[-dx, ax - (cx - w)], [dx, cx + w - ax], [-dy, ay - (cy - h)], [dy, cy + h - ay]];
    for (const [pp, qq] of edges) {
      if (Math.abs(pp) < 1e-12) {
        if (qq < 0) return false;
        continue;
      }
      const r = qq / pp;
      if (pp < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
    return true;
  };
  /**
   * How clear a number centred at (cx, cy) is of everything: at least 1 when
   * nothing comes inside its margins, less the further something intrudes.
   */
  const clearance = (cx: number, cy: number): number => {
    let hit = false;
    // on the mirror's reflecting side, with room to spare, all along its width
    for (const i of [-1, 0, 1]) hit ||= cy - hh - 0.09 < gy(M((cx + i * hw - L.px) / L.gs));
    for (const l of lines) hit ||= crosses(cx, cy, hw + 0.06, hh + 0.06, l[0], l[1], l[2], l[3]);
    // (a number wholly above the mirror's highest point cannot touch it)
    for (let k = 0; k + 3 < mir.length && !hit && cy - hh - 0.09 < mirTop; k += 2) hit = crosses(cx, cy, hw + 0.09, hh + 0.09, mir[k]!, mir[k + 1]!, mir[k + 2]!, mir[k + 3]!);
    let dLine = 9, dMir = 9, dArc = 9;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const x = cx + i * hw, y = cy + j * hh;
        dArc = Math.min(dArc, Math.hypot(x - wx, y - wy) - R);
        if (!hit) continue;
        for (const l of lines) dLine = Math.min(dLine, segDist(x, y, l[0], l[1], l[2], l[3]));
        for (let k = 0; k + 3 < mir.length; k += 2) dMir = Math.min(dMir, segDist(x, y, mir[k]!, mir[k + 1]!, mir[k + 2]!, mir[k + 3]!));
      }
    }
    let c = dArc / 0.06;
    if (other) c = Math.min(c, Math.max(Math.abs(cx - other[0]) - 2 * hw, Math.abs(cy - other[1]) - 2 * hh) / 0.06);
    // something crosses the box: never clear, and ranked by how nearly it misses
    if (hit) c = Math.min(c, 0.9 * Math.min(1, dLine / 0.3, dMir / 0.3));
    return c;
  };
  const at = (phi: number, r: number): [number, number] => [wx + r * Math.cos(nAng + phi), wy + r * Math.sin(nAng + phi)];
  /** How far from its arc, plus a charge for sitting on a path already found or across the normal from its arc. */
  const costAt = (cx: number, cy: number): number => {
    let on = false;
    for (const l of faint) on ||= crosses(cx, cy, hw + 0.04, hh + 0.04, l[0], l[1], l[2], l[3]);
    // which side of the normal it is on: its own leg's side, unless that costs a lot
    const side = Math.sin(Math.atan2(cy - wy, cx - wx) - nAng) * Math.sign(own);
    return Math.hypot(cx - mx, cy - my) + (on ? 0.55 : 0) + (side < 0 ? 0.7 : 0);
  };
  let best: [number, number] | null = null, bestCost = Infinity;
  let safest: [number, number] = [0, 0.95 * L.gs], safestC = -Infinity;
  for (const k of [0.8, 0.95, 1.15, 1.4]) {
    for (let d = -80; d <= 80; d += 2) {
      const phi = (d * Math.PI) / 180, r = k * L.gs;
      const [cx, cy] = at(phi, r);
      const c = clearance(cx, cy);
      if (c > safestC) {
        safestC = c;
        safest = [phi, r];
      }
      const cost = costAt(cx, cy);
      if (c >= 1 && cost < bestCost) {
        bestCost = cost;
        best = [phi, r];
      }
    }
  }
  let pick = best ?? safest;
  const last = lastSpot[which];
  if (last && best) {
    // Following the arc in small steps is free. A hop to a different place has
    // to be clearly better than staying, or the number flickers between two
    // spots that are as good as each other.
    const [lx, ly] = at(last[0], last[1]);
    const [bx, by] = at(best[0], best[1]);
    if (Math.hypot(bx - lx, by - ly) > 0.2 && clearance(lx, ly) >= 1 && costAt(lx, ly) <= bestCost + 0.22) pick = last;
  }
  lastSpot[which] = pick;
  return at(pick[0], pick[1]);
}

/** What the page reads off, for the picture and for checking it. */
function measure(t = state.t) {
  const px = t, py = M(t);
  const nl = Math.hypot(-dM(t), 1);
  const nx = -dM(t) / nl, ny = 1 / nl;
  const ax = state.A[0] - px, ay = state.A[1] - py, la = Math.hypot(ax, ay);
  const bx = state.B[0] - px, by = state.B[1] - py, lb = Math.hypot(bx, by);
  return {
    px, py, nx, ny, ax, ay, bx, by,
    angleIn: angleBetween(ax / la, ay / la, nx, ny),
    angleOut: angleBetween(bx / lb, by / lb, nx, ny),
    length: la + lb,
    slope: dPathLength(t),
  };
}

function draw(): void {
  if (shapeDirty) rebuild();
  const m = measure();
  const wx = gx(m.px), wy = gy(m.py);
  const A: Pt = [gx(state.A[0]), gy(state.A[1]), 0], B: Pt = [gx(state.B[0]), gy(state.B[1]), 0];

  setPolyline(path, [A, [wx, wy, 0], B]);
  setPolyline(normal, [[wx - m.nx * 0.3 * L.gs, wy - m.ny * 0.3 * L.gs, 0], [wx + m.nx * 1.05 * L.gs, wy + m.ny * 1.05 * L.gs, 0]]);
  const R = 0.52 * L.gs, nAng = Math.atan2(m.ny, m.nx);
  setArc(arcIn, wx, wy, nAng, Math.atan2(m.ay, m.ax), R);
  setArc(arcOut, wx, wy, nAng, Math.atan2(m.by, m.bx), R * 0.8);

  markA.position.set(A[0], A[1], 0.3);
  ringA.position.set(A[0], A[1], 0.32);
  markB.position.set(B[0], B[1], 0.3);
  ringB.position.set(B[0], B[1], 0.32);
  markP.position.set(wx, wy, 0.35);
  ringP.position.set(wx, wy, 0.36);
  nameA.position.set(A[0], A[1] + 0.22, 0.3);
  nameB.position.set(B[0], B[1] + 0.22, 0.3);

  // each angle's number beside its own arc; the arcs, the numbers and the
  // tangent go ochre together when the graph is flat here
  const isFlat = Math.abs(m.slope) < 0.004;
  setText(readIn, `${fixed(m.angleIn, 1)}°`);
  setText(readOut, `${fixed(m.angleOut, 1)}°`);
  setText(graphTitle, `path length  ${fixed(m.length, 3)}`);
  tint(readIn, isFlat ? C.ochre : C.blue);
  tint(readOut, isFlat ? C.ochre : C.moss);
  const sa = wrap(Math.atan2(m.ay, m.ax) - nAng), sb = wrap(Math.atan2(m.by, m.bx) - nAng);
  const lines: [number, number, number, number][] = [
    [wx, wy, A[0] as number, A[1] as number],
    [wx, wy, B[0] as number, B[1] as number],
    [wx - m.nx * 0.3 * L.gs, wy - m.ny * 0.3 * L.gs, wx + m.nx * 1.05 * L.gs, wy + m.ny * 1.05 * L.gs],
  ];
  // the paths already found are lines too, but faint ones
  const faint: [number, number, number, number][] = [];
  crit.forEach((c, i) => {
    if (!found.has(i) || Math.abs(c - state.t) < 1e-9) return;
    faint.push([gx(c), gy(M(c)), A[0] as number, A[1] as number], [gx(c), gy(M(c)), B[0] as number, B[1] as number]);
  });
  const pin = placeNumber('in', sa, wx, wy, nAng, lines, faint, null);
  const pout = placeNumber('out', sb, wx, wy, nAng, lines, faint, pin);
  readIn.position.set(pin[0], pin[1], 0.3);
  readOut.position.set(pout[0], pout[1], 0.3);
  lineColor(arcIn, isFlat ? C.ochre : C.blue);
  lineColor(arcOut, isFlat ? C.ochre : C.moss);
  lineColor(tangent, isFlat ? C.ochre : C.rust);

  // the graph: the point, and the tangent whose going flat is the condition
  const X = qx(state.t), Y = qy(m.length);
  graphDot.position.set(X, Y, 0.3);
  ringG.position.set(X, Y, 0.32);
  const dirX = (L.x1 - L.x0) / (T1 - T0), dirY = ((L.y1 - L.y0) / (lMax - lMin)) * m.slope;
  const dl = Math.hypot(dirX, dirY) || 1, half = 0.62 * (L.tall ? 0.9 : 1);
  setPolyline(tangent, [[X - (dirX / dl) * half, Y - (dirY / dl) * half, 0], [X + (dirX / dl) * half, Y + (dirY / dl) * half, 0]]);
  plumb.visible = L.tall;
  if (L.tall) setPolyline(plumb, [[X, wy - 0.26, 0], [X, Y + 0.2, 0]]);

  // the paths found so far stay
  for (let i = 0; i < MAX_CRIT; i++) {
    const on = i < crit.length && found.has(i);
    foundPaths[i]!.visible = critMarks[i]!.stem.visible = critMarks[i]!.d.visible = on;
    if (!on) continue;
    const c = crit[i]!, y = qy(pathLength(c));
    setPolyline(foundPaths[i]!, [A, [gx(c), gy(M(c)), 0], B]);
    setPolyline(critMarks[i]!.stem, [[qx(c), L.y0, 0], [qx(c), y, 0]]);
    critMarks[i]!.d.position.set(qx(c), y, 0.2);
  }
}

// ── layout ───────────────────────────────────────────────────────────────────
const resize = (t: ReturnType<typeof label>, size: number) => {
  if (t.fontSize === size) return;
  t.fontSize = size;
  t.sync();
};
page.onLayout((aspect) => {
  const tall = isTall(aspect);
  L.tall = tall;
  if (tall) {
    // The picture over the graph, on one horizontal scale.
    Object.assign(L, { gs: 0.92, px: 0.05, py: 1.75, y0: -3.45, y1: -0.85, text: 0.23 });
    L.x0 = gx(T0);
    L.x1 = gx(T1);
    stage.setContent(2.95, 4.7);
  } else {
    Object.assign(L, { gs: 0.92, px: -2.55, py: -0.3, x0: 1.0, x1: 5.0, y0: -1.55, y1: 1.15, text: 0.2 });
    stage.setContent(5.35, 2.75);
  }
  for (const t of [readIn, readOut, graphTitle]) resize(t, L.text);
  // Wide: the graph's title over its top left corner. Tall: under the graph,
  // so the guide from the bounce point down to the graph never runs through it.
  const anchor = tall ? 'top' : 'bottom';
  if (graphTitle.anchorY !== anchor) {
    graphTitle.anchorY = anchor;
    graphTitle.sync();
  }
  graphTitle.position.set(L.x0, tall ? L.y0 - 0.16 : L.y1 + 0.12, 0);
  shapeDirty = true;
});

// ── controls ─────────────────────────────────────────────────────────────────
bar.slider('bend', { min: 0, max: 1.6, step: 0.01, value: state.bend }, (v) => {
  state.bend = v;
  reshape();
});

// the bounce point, along the mirror
drag.add({
  get: () => [gx(state.t), gy(M(state.t)), 0],
  set: (p) => moveTo((p.x - L.px) / L.gs),
  pick: 30,
});
// the same point, on the graph
drag.add({
  get: () => [qx(state.t), qy(pathLength(state.t)), 0],
  set: (p) => moveTo(T0 + ((p.x - L.x0) / (L.x1 - L.x0)) * (T1 - T0)),
  pick: 30,
});
// the two ends
for (const end of [state.A, state.B]) {
  drag.add({
    get: () => [gx(end[0]), gy(end[1]), 0],
    set: (p) => {
      end[0] = clamp((p.x - L.px) / L.gs, END_X[0], END_X[1]);
      end[1] = clamp((p.y - L.py) / L.gs, END_Y[0], END_Y[1]);
      reshape();
    },
    pick: 28,
  });
}

reshape();
stage.frame(draw);
stage.start();

(window as unknown as { __demo: unknown }).__demo = {
  state,
  measure,
  moveTo,
  get crit() { return crit; },
  get found() { return [...found]; },
  numbers: () => ({ in: [readIn.position.x, readIn.position.y], out: [readOut.position.x, readOut.position.y], text: L.text }),
  world: () => ({ p: [gx(state.t), gy(M(state.t))], a: [gx(state.A[0]), gy(state.A[1])], b: [gx(state.B[0]), gy(state.B[1])], g: [qx(state.t), qy(pathLength(state.t))] }),
};
