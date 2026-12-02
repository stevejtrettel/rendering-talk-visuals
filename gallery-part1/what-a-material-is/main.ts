/**
 * What a material is.
 *
 * Gallery build consolidating the talk's material-square, brdf-square,
 * brdf-fan, local-response and room-materials (Steve, 2026-10-29 to 11-04).
 * T is local: at one point of a surface it is a rule f(u -> v) taking light
 * arriving from direction u to light leaving in direction v. In 2D a direction
 * is an angle, so f is a function on circle x circle, drawn unwrapped to a
 * square. Three views:
 *
 *   one material   (material-square, with brdf-square's slice and brdf-fan's
 *                  fan) The object and a point p on it; the incoming ray
 *                  (ochre) and outgoing ray (blue) are one point of the square,
 *                  the marker. The faint fan at p is the square's column at
 *                  that u: where light from u goes (the vertical slice).
 *                  Axes run -90..270 from the normal so above and below the
 *                  surface are each one half; the square's opposite edges are
 *                  the same directions (it is a torus). Brightness is f on one
 *                  compressed scale; a mirror's or clear glass's f is a spike,
 *                  drawn as a line whose brightness is its share. Glass is
 *                  Snell + Fresnel (index 1.5), with total internal reflection
 *                  from inside; foggy glass blurs every line into a band; paper
 *                  is dim in all four quadrants.
 *   light at a point (local-response) A point on the beam room's floor. Left,
 *                  the room's real light arriving there (lightAlong, the
 *                  equilibrium read from the baked beamroom-eq.bin); right,
 *                  what the material sends out,
 *                      L_out(v) = \int f(u -> v) L_in(u) cos(theta_u) du,
 *                  wavelength by wavelength, for a grey material of
 *                  reflectance 0.8. "one in" shows one row of f; "one out"
 *                  shows each incoming direction's contribution to one
 *                  outgoing direction. Lengths on a compressed scale
 *                  (1 - exp(-x/q), q the 60th percentile), so the beam's one
 *                  bright direction does not shrink every other arrow away.
 *   the room       (room-materials) Every piece of the room's boundary stores
 *                  its own f; pick a piece and its square is drawn, each texel
 *                  coloured by the RGB multiplier there (walls: albedo / 2 in
 *                  and out above; mirrors: the line v = -u on both sides;
 *                  the housing: nothing).
 *
 * Opens on one material, glossy, the incoming direction sweeping and the
 * outgoing one riding the mirror direction; grab anything to stop.
 */

import * as THREE from 'three';
import { C, ROOM_INK, flat, PAPER } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline } from '@/lines';
import { label, setText } from '@/text';
import { xyzToHex } from '@/response';
import {
  type Vec, type Seg, v, add, sub, dot, perp, unit, NS, toXYZ, ROOM_HALF, ROOM_R, segs, RED, GREEN, WHITE, MIRROR_R, FLAT, HOUSING, spectrum,
  lightAlong, drawRoom,
} from '../_shell/beamroom';

const page = createPage({
  title: 'What a material is',
  caption: 'At one point, a material is a function of two directions: light in from u, out along v. Drag the marker or the rays.',
});
const { stage, bar, drag } = page;

type View = 'one' | 'light' | 'room';
const MATERIALS = ['matte', 'glossy', 'mirror', 'glass', 'foggy glass', 'paper'] as const;
type Material = (typeof MATERIALS)[number];
type Mode = 'all' | 'in' | 'out';
const state = { view: 'one' as View, material: 'glossy' as Material, sweep: true, u: -40, v: 40, mode: 'all' as Mode, angle: -40 };

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const W = (g: THREE.Object3D, x: number, y: number) => new THREE.Vector3(g.position.x + x, g.position.y + y, 0);
function arrowHeadMesh(color: number, len = 0.2, half = 0.08): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -len, half, 0, -len, -half, 0], 3));
  return new THREE.Mesh(g, flat(color));
}

const oneView = new THREE.Group();
const lightView = new THREE.Group();
const roomView = new THREE.Group();
stage.add(oneView, lightView, roomView);

// =====================================================================================
// One material (material-square + slice fan)
// =====================================================================================
const objG = new THREE.Group();
const sqG = new THREE.Group();
oneView.add(objG, sqG);
const HALF = 1.8;
const RING = 1.3;
const OBJ = { x0: -2.0, x1: 2.0, depth: 1.6 };
const SNAP = 4;
const RHO = 0.8;
const MIRROR_RHO = 0.9;
const IOR = 1.5;
const GLOSS_SIGMA = 9;
const FOG_SIGMA = 12;
const N = 720;
const LINE_R = 1.6;
const tone = (x: number) => x / (x + 0.6);
const A0 = -90;
const angleAt = (i: number) => A0 + (360 * (i + 0.5)) / N;
const texelOf = (a: number) => ((((a - A0) % 360) + 360) % 360) / (360 / N) - 0.5;
const above = (a: number) => a > -90 && a < 90;
function fresnel(cosI: number, eta: number): number {
  const sinT2 = eta * eta * (1 - cosI * cosI);
  if (sinT2 >= 1) return 1;
  const cosT = Math.sqrt(1 - sinT2);
  const rs = (eta * cosI - cosT) / (eta * cosI + cosT);
  const rp = (cosI - eta * cosT) / (cosI + eta * cosT);
  return (rs * rs + rp * rp) / 2;
}
const bent = (a: number) => deg(Math.asin(Math.sin(rad(a)) / IOR));
function glassTargets(u: number): [number, number][] {
  if (above(u)) {
    const F = fresnel(Math.cos(rad(u)), 1 / IOR);
    return [[-u, F], [180 + bent(u), 1 - F]];
  }
  const g = ((u - 180 + 540) % 360) - 180;
  const F = fresnel(Math.cos(rad(g)), IOR);
  const out: [number, number][] = [[180 - g, F]];
  if (F < 1) out.push([deg(Math.asin(Math.sin(rad(g)) * IOR)), 1 - F]);
  return out;
}

const data = new Uint8Array(N * N * 4);
const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
tex.colorSpace = THREE.SRGBColorSpace;
tex.magFilter = THREE.LinearFilter;
tex.minFilter = THREE.LinearFilter;
sqG.add(new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, 2 * HALF), new THREE.MeshBasicMaterial({ map: tex })));
const value = new Float32Array(N * N);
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
function spike(curve: (s: number) => [number, number, number] | null): void {
  const STEPS = 6000;
  for (let k = 0; k <= STEPS; k++) {
    const p = curve(-90 + (180 * k) / STEPS);
    if (!p) continue;
    const [u, vv, share] = p;
    const x = texelOf(u);
    const y = texelOf(vv);
    for (let j = Math.floor(y - LINE_R - 1); j <= Math.ceil(y + LINE_R + 1); j++)
      for (let i = Math.floor(x - LINE_R - 1); i <= Math.ceil(x + LINE_R + 1); i++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const w = Math.max(0, Math.min(1, LINE_R + 0.5 - Math.hypot(i - x, j - y)));
        value[j * N + i] = Math.max(value[j * N + i]!, share * w);
      }
  }
}
function fill(m: Material): void {
  value.fill(0);
  if (m === 'matte' || m === 'paper') {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const same = above(angleAt(i)) === above(angleAt(j));
        const f = m === 'matte' ? (above(angleAt(i)) && above(angleAt(j)) ? RHO / 2 : 0) : same ? 0.5 / 2 : 0.3 / 2;
        value[j * N + i] = tone(f);
      }
  } else if (m === 'glossy') lobes((u) => (above(u) ? [[-u, RHO]] : []), GLOSS_SIGMA);
  else if (m === 'mirror') spike((a) => [a, -a, MIRROR_RHO]);
  else if (m === 'glass') {
    spike((a) => [a, -a, fresnel(Math.cos(rad(a)), 1 / IOR)]);
    spike((a) => [a, 180 + bent(a), 1 - fresnel(Math.cos(rad(a)), 1 / IOR)]);
    spike((a) => [180 + bent(a), a, 1 - fresnel(Math.cos(rad(a)), 1 / IOR)]);
    spike((g) => [180 + g, 180 - g, fresnel(Math.cos(rad(g)), IOR)]);
  } else lobes(glassTargets, FOG_SIGMA);
  for (let k = 0; k < N * N; k++) {
    const g = Math.round(255 * value[k]!);
    data[k * 4] = g;
    data[k * 4 + 1] = Math.round(g * 0.96);
    data[k * 4 + 2] = Math.round(g * 0.9);
    data[k * 4 + 3] = 255;
  }
  tex.needsUpdate = true;
}

// The square's frame, halves, axes.
const toS = (a: number) => ((a - A0) / 360 - 0.5) * 2 * HALF;
const SL = -HALF;
const SR = HALF;
sqG.add(polyline([[SL, SL, 0.02], [SR, SL, 0.02], [SR, SR, 0.02], [SL, SR, 0.02], [SL, SL, 0.02]], { color: C.slate, width: 2 }));
sqG.add(polyline([[toS(90), SL, 0.03], [toS(90), SR, 0.03]], { color: C.slate, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.06 }));
sqG.add(polyline([[SL, toS(90), 0.03], [SR, toS(90), 0.03]], { color: C.slate, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.06 }));
function squareAxes(group: THREE.Group, h: number, size = 1): void {
  const tS = (a: number) => ((a - A0) / 360 - 0.5) * 2 * h;
  for (const a of [-90, 0, 90, 180, 270]) {
    group.add(label(`${a}°`, { size: 0.14 * size, color: C.slate, anchorX: 'center', anchorY: 'top', position: [tS(a), -h - 0.06, 0] }));
    group.add(label(`${a}°`, { size: 0.14 * size, color: C.slate, anchorX: 'right', anchorY: 'middle', position: [-h - 0.08, tS(a), 0] }));
  }
  for (const [a, name] of [[0, 'above'], [180, 'below']] as const) {
    group.add(label(name, { size: 0.17 * size, color: C.ash, anchorX: 'center', anchorY: 'top', position: [tS(a), -h - 0.3 * size, 0] }));
    const side = label(name, { size: 0.17 * size, color: C.ash, anchorX: 'center', anchorY: 'bottom', position: [-h - 0.55 * size, tS(a), 0] });
    side.rotation.z = Math.PI / 2;
    group.add(side);
  }
  group.add(label('incoming direction u', { size: 0.2 * size, color: C.ochre, anchorX: 'center', anchorY: 'top', position: [0, -h - 0.58 * size, 0] }));
  const outName = label('outgoing direction v', { size: 0.2 * size, color: C.blue, anchorX: 'center', anchorY: 'bottom', position: [-h - 0.85 * size, 0, 0] });
  outName.rotation.z = Math.PI / 2;
  group.add(outName);
}
squareAxes(sqG, HALF);
const slice = polyline([[0, SL, 0.04], [0, SR, 0.04]], { color: C.ochre, width: 2.5, opacity: 0.85 });
const marker = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.11, 32), flat(C.rust));
marker.position.z = 0.3;
sqG.add(slice, marker);

// The object, the circle at p, the rays, the fan.
const OUT_INK = PAPER ? C.blue : 0x8fb5d6;
const object = new THREE.Mesh(new THREE.PlaneGeometry(OBJ.x1 - OBJ.x0, OBJ.depth), flat(C.moss, { transparent: true }));
object.position.set(0, -OBJ.depth / 2, -0.2);
objG.add(object);
objG.add(polyline([[OBJ.x0, 0, 0], [OBJ.x1, 0, 0]], { color: C.bone, width: 2.5 }));
objG.add(polyline(Array.from({ length: 121 }, (_, k) => [RING * Math.cos((2 * Math.PI * k) / 120), RING * Math.sin((2 * Math.PI * k) / 120), 0.05] as [number, number, number]), { color: C.slate, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.05 }));
const pDot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), flat(C.bone));
pDot.position.z = 0.3;
objG.add(pDot, label('p', { size: 0.22, color: C.bone, anchorX: 'right', anchorY: 'top', position: [-0.12, -0.06, 0.3] }));
const dirOf = (a: number) => new THREE.Vector2(Math.sin(rad(a)), Math.cos(rad(a)));
const FAN_N = 72;
const fanLines = Array.from({ length: FAN_N }, () => polyline([[0, 0, 0], [0, 0, 0]], { color: OUT_INK, width: 1.6, opacity: 0.4 }));
objG.add(...fanLines);
const inRay = polyline([[0, 0, 0], [0, 0, 0]], { color: C.ochre, width: 4 });
const inHead = arrowHeadMesh(C.ochre);
const outRay = polyline([[0, 0, 0], [0, 0, 0]], { color: OUT_INK, width: 4 });
const outHead = arrowHeadMesh(OUT_INK);
const outGuide = polyline([[0, 0, 0], [0, 0, 0]], { color: C.slate, width: 1.5, dashed: true, dashSize: 0.07, gapSize: 0.06 });
const inGrip = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), flat(C.ochre));
const outGrip = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.1, 20), flat(OUT_INK));
objG.add(inRay, inHead, outRay, outHead, outGuide, inGrip, outGrip);
function ray(line: ReturnType<typeof polyline>, head: THREE.Mesh, from: THREE.Vector2, to: THREE.Vector2): void {
  const d = to.clone().sub(from);
  const back = to.clone().sub(d.clone().setLength(0.12));
  setPolyline(line, [[from.x, from.y, 0.2], [back.x, back.y, 0.2]]);
  head.position.set(to.x, to.y, 0.22);
  head.rotation.z = Math.atan2(d.y, d.x);
}
const wrap = (a: number) => ((((a - A0) % 360) + 360) % 360) + A0;

function updateOne(): void {
  const u = wrap(state.u);
  const vv = wrap(state.v);
  const O = new THREE.Vector2(0, 0);
  const inFrom = dirOf(u).multiplyScalar(RING);
  ray(inRay, inHead, inFrom, dirOf(u).multiplyScalar(0.09));
  inGrip.position.set(inFrom.x, inFrom.y, 0.25);
  const i = Math.max(0, Math.min(N - 1, Math.round(texelOf(u))));
  const j = Math.max(0, Math.min(N - 1, Math.round(texelOf(vv))));
  const f = value[j * N + i]!;
  const len = f * RING;
  const tip = dirOf(vv).multiplyScalar(RING);
  const from = dirOf(vv).multiplyScalar(0.09);
  setPolyline(outGuide, [[from.x, from.y, 0.1], [tip.x, tip.y, 0.1]]);
  outGuide.computeLineDistances();
  outGrip.position.set(tip.x, tip.y, 0.25);
  outRay.visible = outHead.visible = len > 0.04;
  if (outRay.visible) {
    ray(outRay, outHead, from, dirOf(vv).multiplyScalar(0.09 + len));
    outHead.scale.setScalar(Math.min(1, len / 0.4));
  }
  // The fan: the square's column at u, in 5-degree bins (max over each bin, so a spike is not missed).
  const col: number[] = [];
  for (let k = 0; k < FAN_N; k++) {
    let m = 0;
    for (let jj = Math.floor((k * N) / FAN_N); jj < Math.floor(((k + 1) * N) / FAN_N); jj++) m = Math.max(m, value[jj * N + i]!);
    col.push(m);
  }
  const cmax = Math.max(...col, 1e-6);
  fanLines.forEach((l, k) => {
    const a = A0 + (360 * (k + 0.5)) / FAN_N;
    const L = (col[k]! / cmax) * RING * 0.92;
    l.visible = L > 0.02;
    if (l.visible) {
      const d = dirOf(a);
      setPolyline(l, [[d.x * 0.09, d.y * 0.09, 0.08], [d.x * (0.09 + L), d.y * (0.09 + L), 0.08]]);
    }
  });
  void O;
  setPolyline(slice, [[toS(u), SL, 0.04], [toS(u), SR, 0.04]]);
  marker.position.set(toS(u), toS(vv), 0.3);
}
function setMaterial(): void {
  fill(state.material);
  const glassy = state.material === 'glass' || state.material === 'foggy glass';
  const m = object.material as THREE.MeshBasicMaterial;
  m.color.setHex(glassy ? C.blue : state.material === 'paper' ? C.bone : C.moss);
  m.opacity = glassy ? 0.22 : state.material === 'paper' ? 0.1 : 0.45;
  updateOne();
}
function snapped(u: number, vv: number): number {
  const targets = state.material === 'mirror' ? (above(u) ? [-u] : []) : state.material === 'glass' ? glassTargets(u).map(([t]) => t) : [];
  for (const t of targets) {
    const d = ((vv - t + 540) % 360) - 180;
    if (Math.abs(d) < SNAP) return wrap(t);
  }
  return vv;
}
const stopSweep = () => {
  if (!state.sweep) return;
  state.sweep = false;
  sweepCtl.show(false);
};
const sqAngle = (x: number) => A0 + ((Math.max(SL, Math.min(SR - 1e-6, x)) - SL) / (2 * HALF)) * 360;
drag.add({
  get: () => W(sqG, marker.position.x, marker.position.y),
  set: (p) => {
    stopSweep();
    const u = Math.round(sqAngle(p.x - sqG.position.x));
    state.u = u;
    state.v = Math.round(snapped(u, sqAngle(p.y - sqG.position.y)) * 10) / 10;
    updateOne();
  },
  enabled: () => state.view === 'one',
  pick: 22,
});
const angleAtP = (p: THREE.Vector3) => wrap(deg(Math.atan2(p.x - objG.position.x, p.y - objG.position.y)));
drag.add({
  get: () => W(objG, inGrip.position.x, inGrip.position.y),
  set: (p) => {
    stopSweep();
    state.u = Math.round(angleAtP(p));
    updateOne();
  },
  enabled: () => state.view === 'one',
  pick: 26,
});
drag.add({
  get: () => W(objG, outGrip.position.x, outGrip.position.y),
  set: (p) => {
    stopSweep();
    state.v = Math.round(snapped(wrap(state.u), angleAtP(p)) * 10) / 10;
    updateOne();
  },
  enabled: () => state.view === 'one',
  pick: 26,
});
// A click elsewhere on the square jumps the marker there.
stage.canvas.addEventListener('pointerdown', (e) => {
  if (state.view !== 'one' || drag.dragging) return;
  const r = stage.canvas.getBoundingClientRect();
  const w = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0).unproject(stage.camera);
  const x = w.x - sqG.position.x;
  const y = w.y - sqG.position.y;
  if (Math.abs(x) < HALF && Math.abs(y) < HALF) {
    stopSweep();
    const u = Math.round(sqAngle(x));
    state.u = u;
    state.v = Math.round(snapped(u, sqAngle(y)) * 10) / 10;
    updateOne();
  }
});

// =====================================================================================
// Light at a point (local-response)
// =====================================================================================
const P_ROOM = v(1.6, -ROOM_HALF.y);
const DISC_R = 1.85;
const NDIR = 33;
const GLOSS = 24;
const lroom = new THREE.Group();
lroom.scale.setScalar(0.27);
lightView.add(lroom);
drawRoom(lroom, { wallInk: PAPER ? 0x9aa3ab : C.slate });
{
  lroom.add(polyline(Array.from({ length: 41 }, (_, k) => [P_ROOM.x + 0.5 * Math.cos((2 * Math.PI * k) / 40), P_ROOM.y + 0.5 * Math.sin((2 * Math.PI * k) / 40), 0.2] as [number, number, number]), { color: C.ochre, width: 3 }));
  const d = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), flat(C.ochre));
  d.position.set(P_ROOM.x, P_ROOM.y, 0.2);
  lroom.add(d);
}
const ldir = (a: number): Vec => v(Math.sin(rad(a)), Math.cos(rad(a)));
const angles = Array.from({ length: NDIR }, (_, i) => -88 + (176 * i) / (NDIR - 1));
const FINE = 361;
const fineAngles = Array.from({ length: FINE }, (_, i) => -90 + (180 * (i + 0.5)) / FINE);
function incoming(a: number): Float64Array {
  const out = new Float64Array(NS);
  const d = ldir(a);
  lightAlong(v(P_ROOM.x, P_ROOM.y + 1e-3), v(-d.x, -d.y), out, []);
  return out;
}
const fineIn = fineAngles.map(incoming);
const shownIn = angles.map(incoming);
const GLOSS_K = (() => {
  let s = 0;
  for (const b of fineAngles) s += Math.max(0, Math.cos(rad(b))) ** GLOSS * Math.cos(rad(b)) * (Math.PI / FINE);
  return RHO / s;
})();
type LMat = 'matte' | 'glossy' | 'mirror';
const lmat = (): LMat => (state.material === 'matte' || state.material === 'mirror' ? state.material : 'glossy');
const fl = (a: number, b: number) => (lmat() === 'matte' ? RHO / 2 : GLOSS_K * Math.max(0, Math.cos(rad(a + b))) ** GLOSS);
function lOut(b: number): Float64Array {
  const out = new Float64Array(NS);
  if (lmat() === 'mirror') {
    const L = incoming(-b);
    for (let n = 0; n < NS; n++) out[n] = RHO * L[n]!;
    return out;
  }
  fineAngles.forEach((a, i) => {
    const w = fl(a, b) * Math.cos(rad(a)) * (Math.PI / FINE);
    const L = fineIn[i]!;
    for (let n = 0; n < NS; n++) out[n]! += w * L[n]!;
  });
  return out;
}
const Yof = (s: Float64Array) => toXYZ(s)[1];
const DIM = PAPER ? C.slate : C.slateDeep;
const PLOT_INK = PAPER ? C.bone : C.bone;
/** The colour of a spectrum with its brightness taken out; on paper, darkened to read as ink. */
function hue(s: Float64Array): number {
  const [X, Y, Z] = toXYZ(s);
  if (Y <= 0) return DIM;
  const c = new THREE.Color(xyzToHex(X / Y, 1, Z / Y));
  const m = Math.max(c.r, c.g, c.b, 1e-6);
  c.setRGB(c.r / m, c.g / m, c.b / m);
  if (PAPER) c.multiplyScalar(0.62);
  return c.getHex();
}
interface Plot {
  g: THREE.Group;
  arrows: { line: ReturnType<typeof polyline>; head: THREE.Mesh }[];
  outline: ReturnType<typeof polyline>;
}
function makePlot(name: string): Plot {
  const g = new THREE.Group();
  lightView.add(g);
  g.add(polyline([[-DISC_R - 0.25, 0, 0], [DISC_R + 0.25, 0, 0]], { color: C.moss, width: 7 }));
  g.add(polyline(Array.from({ length: 49 }, (_, k) => {
    const a = -90 + (180 * k) / 48;
    return [DISC_R * Math.sin(rad(a)), DISC_R * Math.cos(rad(a)), -0.1] as [number, number, number];
  }), { color: C.slateDeep, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.06 }));
  const dotM = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), flat(C.ochre));
  dotM.position.z = 0.3;
  g.add(dotM, label(name, { size: 0.22, color: C.ash, anchorX: 'center', anchorY: 'top', position: [0, -0.12, 0] }));
  const arrows = Array.from({ length: NDIR + 1 }, () => {
    const line = polyline([[0, 0, 0], [0, 0, 0]], { color: PLOT_INK, width: 3 });
    const head = arrowHeadMesh(PLOT_INK, 0.17, 0.07);
    g.add(line, head);
    return { line, head };
  });
  const outline = polyline(Array.from({ length: NDIR + 2 }, () => [0, 0, 0] as [number, number, number]), { color: PLOT_INK, width: 1.5, opacity: 0.45 });
  g.add(outline);
  return { g, arrows, outline };
}
const left = makePlot('light arriving at p');
const right = makePlot('light leaving p');
const tArrow = new THREE.Group();
tArrow.add(polyline([[-0.4, 0, 0], [0.32, 0, 0]], { color: C.bone, width: 3 }));
{
  const h = arrowHeadMesh(C.bone, 0.17, 0.07);
  h.position.set(0.42, 0, 0);
  tArrow.add(h);
}
const tLabel = label('T at p', { size: 0.22, color: C.bone, anchorX: 'center', anchorY: 'bottom', position: [0, 0.15, 0] });
tArrow.add(tLabel);
lightView.add(tArrow);

function setArrow(plot: Plot, k: number, a: number, len: number, color: number, inward: boolean, width = 3): void {
  const { line, head } = plot.arrows[k]!;
  const shown = len > 0.012;
  line.visible = head.visible = shown;
  if (!shown) return;
  const d = ldir(a);
  const L = Math.min(1, len) * DISC_R;
  const far = v(d.x * L, d.y * L);
  const near = v(d.x * 0.1, d.y * 0.1);
  const [from, to] = inward ? [far, near] : [near, far];
  setPolyline(line, [[from.x, from.y, 0.1], [to.x - (to.x - from.x) * 0.06, to.y - (to.y - from.y) * 0.06, 0.1]]);
  const lm = line.material as unknown as { color: THREE.Color; linewidth: number };
  lm.color.setHex(color);
  lm.linewidth = width;
  head.position.set(to.x, to.y, 0.12);
  head.rotation.z = Math.atan2(to.y - from.y, to.x - from.x);
  (head.material as THREE.MeshBasicMaterial).color.setHex(color);
}
function setOutline(plot: Plot, lens: number[] | null): void {
  plot.outline.visible = !!lens;
  if (!lens) return;
  setPolyline(plot.outline, [
    [0, 0, 0.05],
    ...angles.map((a, i) => {
      const d = ldir(a);
      const L = Math.min(1, lens[i]!) * DISC_R;
      return [d.x * L, d.y * L, 0.05] as [number, number, number];
    }),
    [0, 0, 0.05],
  ]);
}
const hideFrom = (plot: Plot, k: number) => plot.arrows.slice(k).forEach(({ line, head }) => (line.visible = head.visible = false));
const quantile = (xs: number[], t: number) => {
  const ys = xs.filter((x) => x > 0).sort((a, b) => a - b);
  return ys.length ? ys[Math.floor(t * (ys.length - 1))]! : 1;
};
const ltone = (x: number, q: number) => 1 - Math.exp(-x / q);
const Q_IN = quantile(shownIn.map(Yof), 0.6);
const clampA = (a: number) => Math.max(-88, Math.min(88, a));
let outsAll: Float64Array[] | null = null;
let outsFor = '';
function drawLight(): void {
  const mirror = lmat() === 'mirror';
  if (state.mode === 'all') {
    const inLens = shownIn.map((s) => ltone(Yof(s), Q_IN));
    angles.forEach((a, k) => setArrow(left, k, a, inLens[k]!, hue(shownIn[k]!), true));
    if (outsFor !== lmat()) {
      outsAll = angles.map((b) => lOut(b));
      outsFor = lmat();
    }
    const outLens = outsAll!.map((s) => ltone(Yof(s), Q_IN));
    angles.forEach((b, k) => setArrow(right, k, b, outLens[k]!, hue(outsAll![k]!), false));
    hideFrom(left, NDIR);
    hideFrom(right, NDIR);
    setOutline(left, inLens);
    setOutline(right, outLens);
    return;
  }
  const a0 = clampA(state.angle);
  if (state.mode === 'in') {
    setArrow(left, 0, a0, 1, PLOT_INK, true, 5);
    hideFrom(left, 1);
    setOutline(left, null);
    if (mirror) {
      setArrow(right, 0, -a0, 1, PLOT_INK, false, 5);
      hideFrom(right, 1);
      setOutline(right, null);
      return;
    }
    const row = angles.map((b) => fl(a0, b));
    const m = Math.max(...row);
    const lens = row.map((x) => x / m);
    angles.forEach((b, k) => setArrow(right, k, b, lens[k]!, PLOT_INK, false));
    hideFrom(right, NDIR);
    setOutline(right, lens);
    return;
  }
  const total = lOut(a0);
  setArrow(right, 0, a0, Math.max(0.15, ltone(Yof(total), Q_IN)), hue(total), false, 5);
  hideFrom(right, 1);
  setOutline(right, null);
  if (mirror) {
    const k = angles.reduce((best, a, i) => (Math.abs(a + a0) < Math.abs(angles[best]! + a0) ? i : best), 0);
    setArrow(left, 0, -a0, ltone(Yof(shownIn[k]!), Q_IN), hue(shownIn[k]!), true, 4);
    hideFrom(left, 1);
    setOutline(left, null);
    return;
  }
  const contrib = angles.map((a, k) => fl(a, a0) * Math.cos(rad(a)) * Yof(shownIn[k]!));
  const q = quantile(contrib, 0.6);
  const lens = contrib.map((x) => ltone(x, q));
  angles.forEach((a, k) => setArrow(left, k, a, lens[k]!, hue(shownIn[k]!), true));
  hideFrom(left, NDIR);
  setOutline(left, lens);
}
// Drag the chosen direction (one in: on the left plot; one out: on the right).
const chosenPlot = () => (state.mode === 'in' ? left : right);
drag.add({
  get: () => {
    const g = chosenPlot().g;
    const d = ldir(clampA(state.angle));
    return W(g, d.x * DISC_R * 0.9, d.y * DISC_R * 0.9);
  },
  set: (p) => {
    const g = chosenPlot().g;
    state.angle = Math.round(clampA(deg(Math.atan2(p.x - g.position.x, p.y - g.position.y))));
    drawLight();
  },
  enabled: () => state.view === 'light' && state.mode !== 'all',
  pick: 40,
});

// =====================================================================================
// The room (room-materials)
// =====================================================================================
const rroom = new THREE.Group();
const rsq = new THREE.Group();
roomView.add(rroom, rsq);
const R_SCALE = 0.53;
rroom.scale.setScalar(R_SCALE);
const RHALF = 1.6;
const RN = 360;
const R_LINE = 1.3;
const ONE = spectrum(() => 1);
const lin = ([X, Y, Z]: [number, number, number]): [number, number, number] => [
  3.2406 * X - 1.5372 * Y - 0.4986 * Z,
  -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
  0.0557 * X - 0.204 * Y + 1.057 * Z,
];
const WHITE_RGB = lin(toXYZ(ONE));
const rgbOf = (s: ArrayLike<number>): [number, number, number] => lin(toXYZ(s)).map((x, c) => Math.max(0, x / WHITE_RGB[c]!)) as [number, number, number];
const MULT = new Map<Float64Array, [number, number, number]>([[RED, rgbOf(RED)], [GREEN, rgbOf(GREEN)], [WHITE, rgbOf(WHITE)]]);
type Piece = { s: Seg; name: string; kind: 'matte' | 'mirror' | 'black'; rgb: [number, number, number]; n: Vec };
const pieces: Piece[] = segs.map((s) => {
  const mid = add(s.a, sub(s.b, s.a), 0.5);
  if (s.kind === 'diffuse') {
    const name = s.albedo === RED ? 'red wall' : s.albedo === GREEN ? 'green wall' : mid.y > 0 ? 'ceiling' : 'floor';
    return { s, name, kind: 'matte', rgb: MULT.get(s.albedo!)!, n: s.n };
  }
  if (s.kind === 'mirror') {
    const flatOne = Math.abs(dot(sub(mid, FLAT.mid), perp(FLAT.dir))) < 1e-6;
    return { s, name: flatOne ? 'flat mirror' : 'curved mirror', kind: 'mirror', rgb: [MIRROR_R, MIRROR_R, MIRROR_R], n: s.n };
  }
  let n = perp(unit(sub(s.b, s.a)));
  const hc = HOUSING.reduce((acc, p) => add(acc, p, 0.25), v(0, 0));
  if (dot(n, sub(mid, hc)) < 0) n = v(-n.x, -n.y);
  return { s, name: 'lamp housing', kind: 'black', rgb: [0, 0, 0], n };
});
const P3 = (p: Vec, z = 0): [number, number, number] => [p.x, p.y, z];
{
  // The room's floor, so its white walls read on the page.
  const hx = ROOM_HALF.x - ROOM_R;
  const hy = ROOM_HALF.y - ROOM_R;
  const pts: THREE.Vector2[] = [];
  for (const [cx, cy, a0] of [[hx, hy, 0], [-hx, hy, 90], [-hx, -hy, 180], [hx, -hy, 270]] as const)
    for (let k = 0; k <= 8; k++) {
      const a = rad(a0 + (90 * k) / 8);
      pts.push(new THREE.Vector2(cx + ROOM_R * Math.cos(a), cy + ROOM_R * Math.sin(a)));
    }
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), flat(PAPER ? 0x3a3936 : 0x101113));
  floor.position.z = -0.05;
  rroom.add(floor);
}
const hexOf = (rgb: [number, number, number]) => new THREE.Color(...rgb.map((x) => Math.min(1, x * 1.15))).getHex();
for (const pc of pieces) {
  const inset = (p: Vec) => (pc.kind === 'matte' ? add(p, pc.n, 0.05) : p);
  const color = pc.kind === 'matte' ? hexOf(pc.rgb) : pc.kind === 'mirror' ? ROOM_INK : 0x6b6b6b;
  rroom.add(polyline([P3(inset(pc.s.a)), P3(inset(pc.s.b))], { color, width: pc.kind === 'matte' ? 7 : 5 }));
}
rroom.add(polyline([P3(HOUSING[0]!, 0.01), P3(HOUSING[3]!, 0.01)], { color: C.ochre, width: 5 }));
const pick = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), flat(C.rust));
const normal = polyline([[0, 0, 0], [0, 0, 0]], { color: C.rust, width: 3.5 });
const normalHead = arrowHeadMesh(C.rust, 0.28, 0.12);
rroom.add(pick, normal, normalHead);
const rdata = new Uint8Array(RN * RN * 4);
const rtex = new THREE.DataTexture(rdata, RN, RN, THREE.RGBAFormat);
rtex.colorSpace = THREE.SRGBColorSpace;
rtex.magFilter = THREE.LinearFilter;
rtex.minFilter = THREE.LinearFilter;
rsq.add(new THREE.Mesh(new THREE.PlaneGeometry(2 * RHALF, 2 * RHALF), new THREE.MeshBasicMaterial({ map: rtex })));
const rAngleAt = (i: number) => A0 + (360 * (i + 0.5)) / RN;
const rTexelOf = (a: number) => ((((a - A0) % 360) + 360) % 360) / (360 / RN) - 0.5;
{
  const tS = (a: number) => ((a - A0) / 360 - 0.5) * 2 * RHALF;
  rsq.add(polyline([[-RHALF, -RHALF, 0.02], [RHALF, -RHALF, 0.02], [RHALF, RHALF, 0.02], [-RHALF, RHALF, 0.02], [-RHALF, -RHALF, 0.02]], { color: C.slate, width: 2 }));
  rsq.add(polyline([[tS(90), -RHALF, 0.03], [tS(90), RHALF, 0.03]], { color: C.slate, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.06 }));
  rsq.add(polyline([[-RHALF, tS(90), 0.03], [RHALF, tS(90), 0.03]], { color: C.slate, width: 1.5, dashed: true, dashSize: 0.06, gapSize: 0.06 }));
}
squareAxes(rsq, RHALF, 0.9);
const rTitle = label('', { size: 0.24, color: C.bone, anchorX: 'center', anchorY: 'bottom', position: [0, RHALF + 0.42, 0] });
const rSub = label('', { size: 0.17, color: C.ash, anchorX: 'center', anchorY: 'bottom', position: [0, RHALF + 0.12, 0] });
rsq.add(rTitle, rSub);
const rvalue = new Float32Array(RN * RN * 3);
function fillPiece(pc: Piece): void {
  rvalue.fill(0);
  if (pc.kind === 'matte')
    for (let j = 0; j < RN; j++)
      for (let i = 0; i < RN; i++)
        if (above(rAngleAt(i)) && above(rAngleAt(j))) for (let c = 0; c < 3; c++) rvalue[(j * RN + i) * 3 + c] = pc.rgb[c]!;
  if (pc.kind === 'mirror') {
    const STEPS = 3000;
    for (const off of [0, 180])
      for (let k = 0; k <= STEPS; k++) {
        const g = -90 + (180 * k) / STEPS;
        const x = rTexelOf(off + g);
        const y = rTexelOf(off - g);
        for (let jj = Math.floor(y - R_LINE - 1); jj <= Math.ceil(y + R_LINE + 1); jj++)
          for (let ii = Math.floor(x - R_LINE - 1); ii <= Math.ceil(x + R_LINE + 1); ii++) {
            if (ii < 0 || jj < 0 || ii >= RN || jj >= RN) continue;
            const w = Math.max(0, Math.min(1, R_LINE + 0.5 - Math.hypot(ii - x, jj - y)));
            for (let c = 0; c < 3; c++) rvalue[(jj * RN + ii) * 3 + c] = Math.max(rvalue[(jj * RN + ii) * 3 + c]!, pc.rgb[c]! * w);
          }
      }
  }
  for (let k = 0; k < RN * RN; k++) {
    for (let c = 0; c < 3; c++) rdata[k * 4 + c] = Math.round(255 * Math.min(1, rvalue[k * 3 + c]!));
    rdata[k * 4 + 3] = 255;
  }
  rtex.needsUpdate = true;
  const [r, g, b] = pc.rgb;
  setText(rTitle, pc.name);
  setText(rSub, pc.kind === 'black' ? 'absorbs everything: (0, 0, 0)' : `RGB multiplier (${r.toFixed(2)}, ${g.toFixed(2)}, ${b.toFixed(2)})`);
}
let current: Piece | null = null;
let pickAt = v(0, 0);
function showPiece(pc: Piece, p: Vec): void {
  pickAt = p;
  pick.position.set(p.x, p.y, 0.3);
  const tip = add(p, pc.n, 0.9);
  setPolyline(normal, [P3(p, 0.25), P3(add(p, pc.n, 0.7), 0.25)]);
  normalHead.position.set(tip.x, tip.y, 0.26);
  normalHead.rotation.z = Math.atan2(pc.n.y, pc.n.x);
  if (pc.name !== current?.name) fillPiece(pc);
  current = pc;
}
function nearestPiece(q: Vec): { pc: Piece; d: number; p: Vec } | null {
  let best: { pc: Piece; d: number; p: Vec } | null = null;
  for (const pc of pieces) {
    const ab = sub(pc.s.b, pc.s.a);
    const t = Math.max(0, Math.min(1, dot(sub(q, pc.s.a), ab) / dot(ab, ab)));
    const p = add(pc.s.a, ab, t);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (!best || d < best.d) best = { pc, d, p };
  }
  return best;
}
const roomPoint = (e: PointerEvent): Vec => {
  const r = stage.canvas.getBoundingClientRect();
  const w = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0).unproject(stage.camera);
  return v((w.x - rroom.position.x) / R_SCALE, (w.y - rroom.position.y) / R_SCALE);
};
// Hover (or touch) any piece of the boundary.
for (const type of ['pointermove', 'pointerdown'] as const)
  stage.canvas.addEventListener(type, (e) => {
    if (state.view !== 'room') return;
    const best = nearestPiece(roomPoint(e));
    const near = best && best.d < 0.35;
    stage.canvas.style.cursor = near ? 'pointer' : '';
    if (near) showPiece(best.pc, best.p);
  });
{
  const start = pieces.filter((pc) => pc.name === 'red wall');
  const pc = start[Math.floor(start.length / 2)]!;
  showPiece(pc, add(pc.s.a, sub(pc.s.b, pc.s.a), 0.5));
}
void pickAt;

// =====================================================================================
// Controls, layout, frames
// =====================================================================================
const viewCtl = bar.chips<View>(['one', 'light', 'room'], state.view, (vw) => {
  state.view = vw;
  showView();
}, { one: 'one material', light: 'light at a point', room: 'the room' });
bar.sep();
const matCtl = bar.chips<Material>(MATERIALS, state.material, (m) => {
  state.material = m;
  setMaterial();
  drawLight();
});
const modeSep = bar.sep();
const modeCtl = bar.chips<Mode>(['all', 'in', 'out'], 'all', (m) => {
  state.mode = m;
  state.angle = m === 'out' ? 25 : -40;
  drawLight();
}, { all: 'all directions', in: 'one in', out: 'one out' });
const sweepCtl = bar.toggle('sweep', true, (on) => (state.sweep = on));
void viewCtl;

function showView(): void {
  const vw = state.view;
  oneView.visible = vw === 'one';
  lightView.visible = vw === 'light';
  roomView.visible = vw === 'room';
  matCtl.el.style.display = vw === 'room' ? 'none' : '';
  // Light at a point uses the opaque materials only (the floor of the room).
  const buttons = matCtl.el.querySelectorAll('button');
  MATERIALS.forEach((m, i) => ((buttons[i] as HTMLElement).style.display = vw === 'light' && !['matte', 'glossy', 'mirror'].includes(m) ? 'none' : ''));
  if (vw === 'light' && !['matte', 'glossy', 'mirror'].includes(state.material)) matCtl.set('glossy');
  modeCtl.el.style.display = modeSep.style.display = vw === 'light' ? '' : 'none';
  sweepCtl.el.style.display = vw === 'one' ? '' : 'none';
  layout(page.aspect());
  if (vw === 'light') drawLight();
}

function layout(aspect: number): void {
  const tall = isTall(aspect);
  if (state.view === 'one') {
    if (tall) {
      objG.position.set(0, 2.9, 0);
      sqG.position.set(0.45, -1.5, 0);
      stage.setContent(2.5, 4.45);
    } else {
      objG.position.set(-2.8, 0.1, 0);
      sqG.position.set(2.95, 0.2, 0);
      stage.setContent(4.9, 2.25);
    }
  } else if (state.view === 'light') {
    if (tall) {
      lroom.position.set(0, 3.7, 0);
      left.g.position.set(0, 0.55, 0);
      right.g.position.set(0, -3.3, 0);
      tArrow.position.set(0, -0.35, 0);
      tArrow.rotation.z = -Math.PI / 2;
      tLabel.rotation.z = Math.PI / 2;
      tLabel.position.set(0, 0.3, 0);
      tLabel.anchorX = 'left';
      tLabel.anchorY = 'middle';
      tLabel.sync();
      stage.setContent(2.4, 4.6);
    } else {
      lroom.position.set(0, 1.75, 0);
      left.g.position.set(-2.55, -1.95, 0);
      right.g.position.set(2.55, -1.95, 0);
      tArrow.position.set(0, -1.05, 0);
      tArrow.rotation.z = 0;
      tLabel.rotation.z = 0;
      tLabel.position.set(0, 0.15, 0);
      tLabel.anchorX = 'center';
      tLabel.anchorY = 'bottom';
      tLabel.sync();
      stage.setContent(4.75, 2.72);
    }
    lightView.position.set(0, tall ? 0 : -0.1, 0);
  } else if (tall) {
    rroom.position.set(0, 2.55, 0);
    rsq.position.set(0.45, -2.0, 0);
    stage.setContent(2.95, 4.4);
  } else {
    rroom.position.set(-2.55, -0.1, 0);
    rsq.position.set(3.45, -0.25, 0);
    stage.setContent(5.5, 2.5);
  }
}
page.onLayout(layout);

stage.duration = 18;
setMaterial();
drawLight();
showView();
stage.frame((t) => {
  if (state.view === 'one' && state.sweep && !drag.dragging) {
    state.u = Math.round(-70 * Math.cos((2 * Math.PI * t) / stage.duration));
    state.v = -state.u;
    updateOne();
  }
});
stage.start();
