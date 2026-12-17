/**
 * A material is a function on a square.
 *
 *   The question     What does a material do to light arriving from one
 *                    direction?
 *   What you change  The material, and the direction the light arrives from:
 *                    drag the ray's end around the circle, or drag across the
 *                    square.
 *   What you read    Where that light goes: the spread drawn at the surface,
 *                    with the share sent back and the share sent through
 *                    written on it, and the same spread as one column of the
 *                    square.
 *
 * In 2D a direction is an angle, so a material is a function f(in, out) of two
 * angles: a picture on a square. Across is the direction the light arrives
 * from, up the direction it leaves in, both measured from the surface's normal
 * and both running from -90 to 270, so that "above the surface" (-90..90) and
 * "below" (90..270) are each one half. The square has four quarters: in and
 * out above (reflection off the front), in above and out below (through), in
 * below and out above (through, the other way), in and out below (reflection
 * off the back). The ink is f on one compressed scale. A perfect mirror's or
 * clear glass's f is a spike, not a function; it is drawn as a line whose
 * darkness is its share of the light.
 *
 * The ochre line on the square is the incoming direction. The column under it
 * is where that light goes, and it is drawn twice more: lifted out as the
 * strip at the square's right edge, and wrapped round the point on the
 * surface as the spread (a spike becomes an arrow, its length its share).
 * Nothing moves unless it is dragged.
 *
 * Words are kept off the picture (Steve, 2026-12-04: the pages were "very
 * full of words"). What is left: the square's end and middle ticks, "in" and
 * "out" on its axes in the two rays' colours, and bare percentages sitting on
 * the arrows or on the spread they measure. The circle carries tick marks at
 * the same four angles, without numbers.
 *
 * Gallery build of the talk's material-square, with brdf-square's slice
 * (demos/material-square, demos/brdf-square; Steve, 2026-11-03). The
 * materials and their maths are material-square's, unchanged:
 *
 *   matte        opaque: f = 0.8 / 2, in and out above only
 *   glossy       opaque: a blurred mirror, a band about out = -in
 *   mirror       opaque: the line out = -in, 90% of the light
 *   glass        the surface of a glass object (index 1.5, glass below):
 *                Snell's law bends the light going through, Fresnel's law
 *                sets the two shares; from inside, past the critical angle,
 *                all of it reflects
 *   foggy glass  the same, every line blurred into a band
 *   paper        thin and translucent: dim everywhere, all four quarters
 *
 * The talk demo also carried a free outgoing direction (one point of the
 * square). It is left out: this page has one thing to move.
 *
 * Query: ?material=glass (spaces as + or -), ?in=<degrees>, ?look=dark.
 */

import * as THREE from 'three';
import { C, flat, PAPER, BACKGROUND } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline } from '@/lines';
import { label, setText } from '@/text';

const qs = new URLSearchParams(location.search);
const page = createPage({ title: 'A material is a function on a square', caption: '' });
const { stage, bar, drag, mount } = page;
stage.duration = 1e6; // nothing here is timed

// --- Figure spec -----------------------------------------------------------
const MATERIALS = ['matte', 'glossy', 'mirror', 'glass', 'foggy glass', 'paper'] as const;
type Material = (typeof MATERIALS)[number];
const HALF = 1.8; // the square's half-side
const RING = 1.3; // the circle of directions about the point
const OBJ = { half: 2.0, depth: 1.6 };
const STRIP = { gap: 0.12, w: 0.45 }; // the column, lifted out at the square's right edge
const RHO = 0.8;
const MIRROR_RHO = 0.9;
const PAPER_BACK = 0.5;
const PAPER_THROUGH = 0.3;
const IOR = 1.5;
const GLOSS_SIGMA = 9; // degrees
const FOG_SIGMA = 12;
const N = 720; // texels a side, half a degree each
const LINE_R = 1.6; // a spike's line, half-width in texels
const FAN_N = 120; // 3-degree bins round the point
/** One scale for every material: matte a mid tone, the bands strong but not solid. */
const tone = (x: number) => x / (x + 0.6);
/** The ink of outgoing light, on the square and at the surface alike. */
const OUT_INK = PAPER ? C.blue : 0x8fb5d6;
/** Title room: the site lays a title block over the top of the window. */
const TITLE_ROOM = 84;
const TITLE_ROOM_NARROW = 48;

const startMaterial = qs.get('material')?.replace(/[+_-]/g, ' ');
const state = {
  material: ((MATERIALS as readonly string[]).includes(startMaterial ?? '') ? startMaterial : 'glossy') as Material,
  u: Number.isFinite(Number(qs.get('in'))) && qs.has('in') ? Number(qs.get('in')) : -40,
};

// --- Directions --------------------------------------------------------------
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const A0 = -90; // the axes run A0 .. A0 + 360
const angleAt = (i: number) => A0 + (360 * (i + 0.5)) / N;
const texelOf = (a: number) => ((((a - A0) % 360) + 360) % 360) / (360 / N) - 0.5;
const wrap = (a: number) => ((((a - A0) % 360) + 360) % 360) + A0;
const above = (a: number) => a > -90 && a < 90;
const dirOf = (a: number) => new THREE.Vector2(Math.sin(rad(a)), Math.cos(rad(a)));
/** Unpolarised Fresnel reflectance at a dielectric boundary; cosI on the side the light comes from, eta = n_from / n_to. */
function fresnel(cosI: number, eta: number): number {
  const sinT2 = eta * eta * (1 - cosI * cosI);
  if (sinT2 >= 1) return 1;
  const cosT = Math.sqrt(1 - sinT2);
  const rs = (eta * cosI - cosT) / (eta * cosI + cosT);
  const rp = (cosI - eta * cosT) / (cosI + eta * cosT);
  return (rs * rs + rp * rp) / 2;
}
/** The glass side's angle for an air-side angle a (Snell's law), both from the normal on their own side. */
const bent = (a: number) => deg(Math.asin(Math.sin(rad(a)) / IOR));
/**
 * Where light from u goes at the glass surface: (direction, share), the
 * reflected one first. Above (in air): reflected to -u, bent through to
 * 180 + bent(u). Below (in glass, angle g from the downward normal): reflected
 * to 180 - g, and, inside the critical angle, bent out into the air.
 */
function glassTargets(u: number): [number, number][] {
  if (above(u)) {
    const F = fresnel(Math.cos(rad(u)), 1 / IOR);
    return [[-u, F], [180 + bent(u), 1 - F]];
  }
  const g = ((u - 180 + 540) % 360) - 180; // -90..90
  const F = fresnel(Math.cos(rad(g)), IOR);
  const out: [number, number][] = [[180 - g, F]];
  if (F < 1) out.push([deg(Math.asin(Math.sin(rad(g)) * IOR)), 1 - F]);
  return out;
}
/** The spikes of a material whose f is not a function: where light from u goes, and how much. */
function spikes(m: Material, u: number): [number, number][] | null {
  if (m === 'mirror') return above(u) ? [[-u, MIRROR_RHO]] : [];
  if (m === 'glass') return glassTargets(u);
  return null;
}
/** The share sent back to the side the light came from, and the share sent through; null if no light can arrive from u. */
function shares(m: Material, u: number): { back: number; through: number } | null {
  if (m === 'paper') return { back: PAPER_BACK, through: PAPER_THROUGH };
  if (m === 'glass' || m === 'foggy glass') {
    const t = glassTargets(u);
    return { back: t[0]![1], through: t[1]?.[1] ?? 0 };
  }
  if (!above(u)) return null; // opaque: its inside sends no light to its surface
  return { back: m === 'mirror' ? MIRROR_RHO : RHO, through: 0 };
}

// --- The square: f as ink ---------------------------------------------------------
const sqG = new THREE.Group();
const objG = new THREE.Group();
stage.add(sqG, objG);

const data = new Uint8Array(N * N * 4);
const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
tex.colorSpace = THREE.SRGBColorSpace;
tex.magFilter = THREE.LinearFilter;
tex.minFilter = THREE.LinearFilter;
const heat = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, 2 * HALF), new THREE.MeshBasicMaterial({ map: tex }));
sqG.add(heat);
const value = new Float32Array(N * N); // ink, 0..1, texel (i = in, j = out)

/** A band of the given share about each target, as a density: normalised so its integral against |cos out| is the share. */
function lobes(targetsOf: (u: number) => [number, number][], sigma: number): void {
  const col = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = angleAt(i);
    for (const [t, share] of targetsOf(u)) {
      const side = above(t);
      let norm = 0;
      for (let j = 0; j < N; j++) {
        const a = angleAt(j);
        if (above(a) !== side) {
          col[j] = 0;
          continue;
        }
        const d = ((a - t + 540) % 360) - 180;
        col[j] = Math.exp((-d * d) / (2 * sigma * sigma));
        norm += col[j]! * Math.abs(Math.cos(rad(a))) * rad(360 / N);
      }
      for (let j = 0; j < N; j++) if (col[j]) value[j * N + i] = Math.max(value[j * N + i]!, tone((share * col[j]!) / norm));
    }
  }
}
/** A spike drawn as a line through the points (in, out) of `curve`, its ink the share. */
function spike(curve: (s: number) => [number, number, number]): void {
  const STEPS = 6000;
  for (let k = 0; k <= STEPS; k++) {
    const [u, v, share] = curve(-90 + (180 * k) / STEPS);
    const x = texelOf(u);
    const y = texelOf(v);
    for (let j = Math.floor(y - LINE_R - 1); j <= Math.ceil(y + LINE_R + 1); j++)
      for (let i = Math.floor(x - LINE_R - 1); i <= Math.ceil(x + LINE_R + 1); i++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const w = Math.max(0, Math.min(1, LINE_R + 0.5 - Math.hypot(i - x, j - y)));
        value[j * N + i] = Math.max(value[j * N + i]!, share * w);
      }
  }
}
const ground = new THREE.Color(BACKGROUND);
const ink = new THREE.Color(OUT_INK);
function fill(m: Material): void {
  value.fill(0);
  if (m === 'matte' || m === 'paper') {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const same = above(angleAt(i)) === above(angleAt(j));
        const f = m === 'matte' ? (above(angleAt(i)) && above(angleAt(j)) ? RHO / 2 : 0) : same ? PAPER_BACK / 2 : PAPER_THROUGH / 2;
        value[j * N + i] = tone(f);
      }
  } else if (m === 'glossy') lobes((u) => (above(u) ? [[-u, RHO]] : []), GLOSS_SIGMA);
  else if (m === 'mirror') spike((a) => [a, -a, MIRROR_RHO]);
  else if (m === 'glass') {
    spike((a) => [a, -a, fresnel(Math.cos(rad(a)), 1 / IOR)]); // reflected, front
    spike((a) => [a, 180 + bent(a), 1 - fresnel(Math.cos(rad(a)), 1 / IOR)]); // through, downward
    spike((a) => [180 + bent(a), a, 1 - fresnel(Math.cos(rad(a)), 1 / IOR)]); // through, upward (the same pairs, reversed)
    spike((g) => [180 + g, 180 - g, fresnel(Math.cos(rad(g)), IOR)]); // reflected inside
  } else lobes(glassTargets, FOG_SIGMA);
  // No ink is the page itself, so the square is not a plate set on the page.
  for (let k = 0; k < N * N; k++) {
    const x = value[k]!;
    data[k * 4] = Math.round(255 * (ground.r + (ink.r - ground.r) * x));
    data[k * 4 + 1] = Math.round(255 * (ground.g + (ink.g - ground.g) * x));
    data[k * 4 + 2] = Math.round(255 * (ground.b + (ink.b - ground.b) * x));
    data[k * 4 + 3] = 255;
  }
  tex.needsUpdate = true;
}
// THREE.Color holds linear values; the bytes above must be sRGB.
ground.convertLinearToSRGB();
ink.convertLinearToSRGB();

// Frame, the two halves, the axes.
const toS = (a: number) => ((a - A0) / 360 - 0.5) * 2 * HALF;
const SL = -HALF;
const SR = HALF;
sqG.add(polyline([[SL, SL, 0.02], [SR, SL, 0.02], [SR, SR, 0.02], [SL, SR, 0.02], [SL, SL, 0.02]], { color: C.slate, width: 2 }));
for (const pts of [[[toS(90), SL, 0.03], [toS(90), SR, 0.03]], [[SL, toS(90), 0.03], [SR, toS(90), 0.03]]] as [number, number, number][][]) {
  const l = polyline(pts, { color: C.slate, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.06 });
  sqG.add(l);
}
// The ends and the middle only: each half is 180 degrees, and the dashed lines are where the surface is.
for (const a of [-90, 90, 270]) {
  sqG.add(label(`${a}°`, { size: 0.15, color: C.slate, anchorX: 'center', anchorY: 'top', position: [toS(a), SL - 0.07, 0] }));
  sqG.add(label(`${a}°`, { size: 0.15, color: C.slate, anchorX: 'right', anchorY: 'middle', position: [SL - 0.08, toS(a), 0] }));
}
sqG.add(label('in', { size: 0.2, color: C.ochre, anchorX: 'center', anchorY: 'top', position: [0, SL - 0.3, 0] }));
sqG.add(label('out', { size: 0.2, color: OUT_INK, anchorX: 'right', anchorY: 'middle', position: [SL - 0.46, 0, 0] }));

// The incoming direction on the square: its column, and a grip under it.
const column = polyline([[0, SL, 0.04], [0, SR, 0.04]], { color: C.ochre, width: 2.5 });
const colGrip = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), flat(C.ochre));
sqG.add(column, colGrip);

// The column lifted out: ink against outgoing direction, at the square's right edge.
const stripX = SR + STRIP.gap;
const stripGeom = new THREE.BufferGeometry();
const stripPos = new Float32Array(N * 2 * 3);
stripGeom.setAttribute('position', new THREE.BufferAttribute(stripPos, 3));
{
  const idx: number[] = [];
  for (let j = 0; j + 1 < N; j++) idx.push(2 * j, 2 * j + 1, 2 * j + 2, 2 * j + 1, 2 * j + 3, 2 * j + 2);
  stripGeom.setIndex(idx);
}
const strip = new THREE.Mesh(stripGeom, flat(OUT_INK, { transparent: true, opacity: 0.85 }));
strip.frustumCulled = false;
sqG.add(strip, polyline([[stripX, SL, 0.03], [stripX, SR, 0.03]], { color: C.ochre, width: 2 }));

// --- The surface, the point, the incoming ray, the spread ---------------------------
const object = new THREE.Mesh(new THREE.PlaneGeometry(2 * OBJ.half, OBJ.depth), flat(C.moss, { transparent: true }));
object.position.set(0, -OBJ.depth / 2, -0.2);
objG.add(object);
objG.add(polyline([[-OBJ.half, 0, 0], [OBJ.half, 0, 0]], { color: C.bone, width: 2.5 }));
{
  const ring = polyline(Array.from({ length: 121 }, (_, k) => [RING * Math.cos((2 * Math.PI * k) / 120), RING * Math.sin((2 * Math.PI * k) / 120), 0.05] as [number, number, number]), { color: C.slate, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.05 });
  objG.add(ring);
}
// The circle carries tick marks at the square's ticks and its middle (the normal, and along the surface).
for (const a of [0, 90, 180, -90]) {
  const d = dirOf(a);
  objG.add(polyline([[d.x * (RING - 0.05), d.y * (RING - 0.05), 0.06], [d.x * (RING + 0.05), d.y * (RING + 0.05), 0.06]], { color: C.slate, width: 1.5 }));
}
const pDot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), flat(C.bone));
pDot.position.z = 0.3;
objG.add(pDot);

function arrowHeadMesh(color: number): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.2, 0.08, 0, -0.2, -0.08, 0], 3));
  return new THREE.Mesh(g, flat(color));
}
/** From `from` to `to`, the head at `to`. */
function ray(line: ReturnType<typeof polyline>, head: THREE.Mesh, from: THREE.Vector2, to: THREE.Vector2): void {
  const d = to.clone().sub(from);
  const back = to.clone().sub(d.clone().setLength(Math.min(0.12, d.length() * 0.6)));
  setPolyline(line, [[from.x, from.y, 0.2], [back.x, back.y, 0.2]]);
  head.position.set(to.x, to.y, 0.22);
  head.rotation.z = Math.atan2(d.y, d.x);
}

// A spread that is a function: a filled shape round the point, a line every 6 degrees.
const fanGeom = new THREE.BufferGeometry();
const fanPos = new Float32Array((FAN_N + 1) * 3);
fanGeom.setAttribute('position', new THREE.BufferAttribute(fanPos, 3));
{
  const idx: number[] = [];
  for (let k = 0; k < FAN_N; k++) idx.push(FAN_N, k, (k + 1) % FAN_N);
  fanGeom.setIndex(idx);
}
const fanFill = new THREE.Mesh(fanGeom, flat(OUT_INK, { transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
fanFill.frustumCulled = false;
const fanLines = Array.from({ length: FAN_N / 2 }, () => polyline([[0, 0, 0], [0, 0, 0]], { color: OUT_INK, width: 1.6, opacity: 0.55 }));
objG.add(fanFill, ...fanLines);

// A spread that is spikes: an arrow each, as long as its share, with the share written by it.
const arrows = [0, 1].map(() => {
  const line = polyline([[0, 0, 0], [0, 0, 0]], { color: OUT_INK, width: 4 });
  const head = arrowHeadMesh(OUT_INK);
  const guide = polyline([[0, 0, 0], [0, 0, 0]], { color: C.slate, width: 1.5, dashed: true, dashSize: 0.07, gapSize: 0.06 });
  const text = label('', { size: 0.17, color: OUT_INK, anchorX: 'center', anchorY: 'middle' });
  objG.add(guide, line, head, text);
  return { line, head, guide, text };
});

const inRay = polyline([[0, 0, 0], [0, 0, 0]], { color: C.ochre, width: 4 });
inRay.material.transparent = true;
const inHead = arrowHeadMesh(C.ochre);
(inHead.material as THREE.MeshBasicMaterial).transparent = true;
const inGrip = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), flat(C.ochre));
objG.add(inRay, inHead, inGrip);

// A spread that is a function has no arrow to carry its share: the share sits on the spread, one for each side it leaves by.
const fanTexts = [0, 1].map(() => {
  const t = label('', { size: 0.17, color: OUT_INK, anchorX: 'center', anchorY: 'middle' });
  objG.add(t);
  return t;
});

const pct = (x: number) => `${Math.round(100 * x)}%`;
/** The column of the square at the incoming direction, on every drawing of it. */
function update(): void {
  const u = wrap(state.u);
  const i = Math.max(0, Math.min(N - 1, Math.round(texelOf(u))));

  // on the square
  setPolyline(column, [[toS(u), SL, 0.04], [toS(u), SR, 0.04]]);
  colGrip.position.set(toS(u), SL, 0.3);
  for (let j = 0; j < N; j++) {
    // a spike is two texels thick: widen it so its bar can be seen
    let x = 0;
    for (let d = -2; d <= 2; d++) x = Math.max(x, value[Math.max(0, Math.min(N - 1, j + d)) * N + i]!);
    const y = toS(angleAt(j));
    stripPos.set([stripX, y, 0.02, stripX + x * STRIP.w, y, 0.02], j * 6);
  }
  stripGeom.attributes.position!.needsUpdate = true;

  // at the surface: the light arriving
  const inFrom = dirOf(u).multiplyScalar(RING);
  ray(inRay, inHead, inFrom, dirOf(u).multiplyScalar(0.09));
  inGrip.position.set(inFrom.x, inFrom.y, 0.25);

  // and where it goes
  const sp = spikes(state.material, u);
  const smooth = sp === null;
  fanFill.visible = smooth;
  const bins: number[] = [];
  for (let k = 0; k < FAN_N; k++) {
    let m = 0;
    if (smooth) for (let j = Math.floor((k * N) / FAN_N); j < Math.floor(((k + 1) * N) / FAN_N); j++) m = Math.max(m, value[j * N + i]!);
    bins.push(m);
    const d = dirOf(A0 + (360 * (k + 0.5)) / FAN_N);
    const r = m > 0 ? 0.09 + m * RING : 0;
    fanPos.set([d.x * r, d.y * r, 0.07], k * 3);
  }
  fanPos.set([0, 0, 0.07], FAN_N * 3);
  fanGeom.attributes.position!.needsUpdate = true;
  fanLines.forEach((l, n) => {
    const k = 2 * n;
    const m = Math.max(bins[k]!, bins[k + 1]!);
    l.visible = smooth && m * RING > 0.02;
    if (!l.visible) return;
    const d = dirOf(A0 + (360 * (k + 1)) / FAN_N);
    setPolyline(l, [[d.x * 0.09, d.y * 0.09, 0.08], [d.x * (0.09 + m * RING), d.y * (0.09 + m * RING), 0.08]]);
  });
  arrows.forEach((a, n) => {
    const t = sp?.[n];
    a.line.visible = a.head.visible = a.guide.visible = a.text.visible = !!t;
    if (!t) return;
    const [v, share] = t;
    const d = dirOf(v);
    const from = d.clone().multiplyScalar(0.09);
    const len = share * RING;
    setPolyline(a.guide, [[from.x, from.y, 0.1], [d.x * RING, d.y * RING, 0.1]]);
    a.guide.computeLineDistances();
    a.line.visible = a.head.visible = len > 0.03;
    if (a.line.visible) {
      ray(a.line, a.head, from, d.clone().multiplyScalar(0.09 + len));
      a.head.scale.setScalar(Math.min(1, len / 0.4));
    }
    // the share, just inside the circle and beside the guide
    const side = new THREE.Vector2(d.y, -d.x).multiplyScalar(0.24 * (d.x >= 0 ? 1 : -1));
    a.text.position.set(d.x * RING * 0.78 + side.x, d.y * RING * 0.78 + side.y, 0.3);
    setText(a.text, pct(share));
  });

  // the shares of a smooth spread, each just past the tip of its own side
  const s = shares(state.material, u);
  const inDir = dirOf(u);
  fanTexts.forEach((t, n) => {
    const share = !smooth || !s ? 0 : n === 0 ? s.back : s.through;
    const sideAbove = n === 0 ? above(u) : !above(u);
    let sx = 0, sy = 0, peak = 0;
    for (let k = 0; k < FAN_N; k++) {
      const a = A0 + (360 * (k + 0.5)) / FAN_N;
      if (above(a) !== sideAbove) continue;
      const d = dirOf(a);
      sx += bins[k]! * d.x;
      sy += bins[k]! * d.y;
      peak = Math.max(peak, bins[k]!);
    }
    t.visible = share >= 0.005 && peak > 0;
    if (!t.visible) return;
    const d = new THREE.Vector2(sx, sy).normalize();
    let r = 0.09 + peak * RING + 0.2;
    if (Math.abs(r - RING) < 0.13) r = RING + 0.15; // not on the dashed circle
    const at = d.clone().multiplyScalar(r);
    // step aside when the incoming ray runs through that spot
    if (d.dot(inDir) > Math.cos(rad(24))) {
      const across = new THREE.Vector2(d.y, -d.x).multiplyScalar(0.34);
      const p1 = at.clone().add(across);
      const p2 = at.clone().sub(across);
      const off = (q: THREE.Vector2) => Math.abs(inDir.x * q.y - inDir.y * q.x);
      at.copy(off(p1) >= off(p2) ? p1 : p2);
    }
    t.position.set(at.x, at.y, 0.3);
    setText(t, pct(share));
  });
  // a ray that cannot be there (from inside an opaque material) is drawn faint
  inRay.material.opacity = (inHead.material as THREE.MeshBasicMaterial).opacity = s ? 1 : 0.3;
}
function setMaterial(): void {
  fill(state.material);
  const glassy = state.material === 'glass' || state.material === 'foggy glass';
  const m = object.material as THREE.MeshBasicMaterial;
  m.color.setHex(glassy ? C.blue : state.material === 'paper' ? C.bone : C.moss);
  m.opacity = glassy ? 0.2 : state.material === 'paper' ? 0.1 : 0.42;
  update();
}

// --- Controls ---------------------------------------------------------------------------
const materialChips = bar.chips<Material>(MATERIALS, state.material, (m) => {
  state.material = m;
  setMaterial();
});
// On a phone the six names take two rows.
Object.assign(materialChips.el.style, { flexWrap: 'wrap', justifyContent: 'center', rowGap: '2px' });

const setU = (a: number) => {
  const u = wrap(Math.round(a));
  if (u === state.u) return;
  state.u = u;
  update();
};
// Drag the ray's end round the circle.
drag.add({
  get: () => [objG.position.x + inGrip.position.x, objG.position.y + inGrip.position.y, 0],
  set: (p) => setU(deg(Math.atan2(p.x - objG.position.x, p.y - objG.position.y))),
  pick: 30,
});
// Or drag anywhere across the square: the column follows.
const canvas = stage.canvas;
const sqAngle = (x: number) => A0 + ((Math.max(SL, Math.min(SR - 1e-6, x)) - SL) / (2 * HALF)) * 360;
const onSquare = (e: PointerEvent): number | null => {
  const r = canvas.getBoundingClientRect();
  const w = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0).unproject(stage.camera);
  const x = w.x - sqG.position.x;
  const y = w.y - sqG.position.y;
  return Math.abs(x) <= HALF + 0.1 && y >= SL - 0.25 && y <= SR ? x : null;
};
let sliding = false;
canvas.addEventListener('pointerdown', (e) => {
  if (drag.dragging) return;
  const x = onSquare(e);
  if (x === null) return;
  e.preventDefault();
  sliding = true;
  setU(sqAngle(x));
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // no capture: the drag still works while the pointer stays over the canvas
  }
});
canvas.addEventListener('pointermove', (e) => {
  const x = onSquare(e);
  if (sliding) {
    const r = canvas.getBoundingClientRect();
    const w = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, 0, 0).unproject(stage.camera);
    setU(sqAngle(w.x - sqG.position.x));
  }
  if (!drag.dragging && (sliding || x !== null)) canvas.style.cursor = 'ew-resize';
});
const release = () => (sliding = false);
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

// --- Layout -------------------------------------------------------------------------------
// The two drawings side by side, or stacked on an upright phone, fitted into
// the window below the room kept for the title.
const SQ_BOX = { x0: SL - 0.85, x1: SR + STRIP.gap + STRIP.w + 0.05, y0: SL - 0.56, y1: SR + 0.08 };
const OBJ_BOX = { x0: -OBJ.half, x1: OBJ.half, y0: -OBJ.depth - 0.04, y1: RING + 0.26 };
const cam = stage.camera as THREE.OrthographicCamera;
let fitted = '';
function fit(): void {
  const w = Math.max(mount.clientWidth, 1);
  const h = Math.max(mount.clientHeight, 1);
  const key = `${w}x${h}`;
  if (key === fitted) return;
  fitted = key;
  const tall = isTall(w / h);
  if (tall) {
    sqG.position.set(-(SQ_BOX.x0 + SQ_BOX.x1) / 2, -2.2, 0);
    objG.position.set(0, sqG.position.y + SQ_BOX.y1 + 0.25 - OBJ_BOX.y0, 0);
  } else {
    // the surface level with the square's middle line: both are the direction along the surface
    objG.position.set(-2.75, 0, 0);
    sqG.position.set(2.35, 0, 0);
  }
  const x0 = Math.min(objG.position.x + OBJ_BOX.x0, sqG.position.x + SQ_BOX.x0);
  const x1 = Math.max(objG.position.x + OBJ_BOX.x1, sqG.position.x + SQ_BOX.x1);
  const y0 = Math.min(objG.position.y + OBJ_BOX.y0, sqG.position.y + SQ_BOX.y0);
  const y1 = Math.max(objG.position.y + OBJ_BOX.y1, sqG.position.y + SQ_BOX.y1);
  // pixels of the mount kept clear at the top (the mount starts a little below the window's top)
  const top = Math.max(0, (window.innerWidth <= 720 ? TITLE_ROOM_NARROW : TITLE_ROOM) - mount.getBoundingClientRect().top);
  const side = window.innerWidth <= 720 ? 8 : 20;
  const s = Math.min((w - 2 * side) / (x1 - x0), (h - top - 6) / (y1 - y0)); // pixels per world unit
  const H = h / (2 * s);
  const cx = (x0 + x1) / 2;
  // the drawing's middle sits at the middle of what is left under the title room
  const cy = (y0 + y1) / 2 - H + (top + (h - top) / 2) / s;
  cam.position.set(cx, cy, 10);
  stage.setContent(0.001, H);
}
page.onLayout(() => {
  fitted = '';
  fit();
});
stage.frame(fit);

setMaterial();
fit();
stage.start();

(window as unknown as { __demo: unknown }).__demo = {
  get material() { return state.material; },
  get u() { return state.u; },
  /** Where the light goes, as drawn: the spikes, or the peak of the column. */
  get out() {
    const u = wrap(state.u);
    const sp = spikes(state.material, u);
    if (sp) return sp.map(([v, share]) => ({ at: wrap(v), share }));
    const i = Math.max(0, Math.min(N - 1, Math.round(texelOf(u))));
    let best = 0, at = 0;
    for (let j = 0; j < N; j++) if (value[j * N + i]! > best) { best = value[j * N + i]!; at = angleAt(j); }
    return [{ at, share: best }];
  },
  /** The square's ink at (in, out). */
  ink: (a: number, b: number) => value[Math.max(0, Math.min(N - 1, Math.round(texelOf(b)))) * N + Math.max(0, Math.min(N - 1, Math.round(texelOf(a))))],
  shares: () => shares(state.material, wrap(state.u)),
};
