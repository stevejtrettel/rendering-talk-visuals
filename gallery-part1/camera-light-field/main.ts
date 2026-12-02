/**
 * A camera reads the light field.
 *
 * Gallery build consolidating the talk's thin-lens-camera, pinhole-camera
 * (aperture 0 is the pinhole: every fan shrinks to the one ray through the
 * lens's centre, so the two clips are one instrument) and camera-cartoon.
 *
 * In the room (src/beamroom.ts, its light already there, read from the baked
 * beamroom-eq.bin beside the page): a box with a lens across its front and 16
 * pixels on its back wall. Pixel j sees a fan of rays, one through each of K
 * points across the lens; a thin lens sends all the light leaving one point
 * F_j of the focus plane onto pixel j, so the ray through lens point a is the
 * line from F_j to a, and
 *
 *     L_j = (1/|A|) \int_A L(a, unit(a - F_j)) da,
 *
 * computed at K points spread evenly across the lens. The graph draws the K
 * spectra faintly and their average boldly. Sharp where the focus plane meets
 * the room; blur elsewhere. A 2D room makes a 1D image.
 *
 * Idealisation, as in the talk: the camera reads the light field and does not
 * change it (a real box would cast a shadow). Exposure as in light-field-room.
 *
 * Opens scanning the pixels one at a time; drag the camera (its body moves it,
 * the knob on the ring turns it), change focus or aperture, or click a pixel
 * of the image to see its fan.
 *
 * Cartoon: the same camera as a diagram, with a made-up scene; one pixel at a
 * time its rays go out through the lens, meet on the plane in focus, and
 * carry on into the scene (camera-cartoon).
 */

import * as THREE from 'three';
import { C, ROOM_INK, flat, PAPER } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline } from '@/lines';
import { label } from '@/text';
import { CMF, xyzToHex } from '@/response';
import { type Vec, v, add, sub, perp, unit, fromAngle, WL0, WL1, NS, nmAt, spectrum, nmColour, toXYZ, ROOM_HALF, L_REF, lightAlong, drawRoom } from '../_shell/beamroom';

const page = createPage({
  title: 'A camera reads the light field',
  caption: 'Each pixel averages the light along a fan of rays through the lens. Drag the camera; close the aperture to a pinhole.',
});
const { stage, bar, drag } = page;

type View = 'room' | 'cartoon';
const state = { view: 'room' as View, rgb: false, scan: true };
const roomView = new THREE.Group();
const cartoonView = new THREE.Group();
stage.add(roomView, cartoonView);
cartoonView.visible = false;

// =====================================================================================
// In the room
// =====================================================================================
const NPIX = 16;
const PER_PIXEL = 1.0;
const HOLD = 3;
const SCAN_DURATION = NPIX * PER_PIXEL + 1 + HOLD;
const ROOM_SCALE = 0.66;
const room = new THREE.Group();
room.scale.setScalar(ROOM_SCALE);
roomView.add(room);
drawRoom(room, { wallInk: PAPER ? 0x9aa3ab : C.slate });

const DEPTH = 0.8;
const WIDTH = 1.6;
const RING = 1.4;
const K = 24;
const params = { aim: 22, focus: 3.2, aperture: 1.0 };
let cam = v(-3.5, -1.3);
const pt = (p: Vec, z = 0): [number, number, number] => [p.x, p.y, z];
const LENS_INK = 0x8fb5d6;

const box = polyline(Array.from({ length: 6 }, () => [0, 0, 0] as [number, number, number]), { color: ROOM_INK, width: 4 });
const ring = polyline(Array.from({ length: 65 }, () => [0, 0, 0] as [number, number, number]), { color: ROOM_INK, width: 2, opacity: 0.35 });
const knob = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), flat(ROOM_INK));
knob.position.z = 0.06;
const sensor = Array.from({ length: NPIX }, () => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flat(0x000000));
  m.position.z = 0.04;
  return m;
});
const lens = polyline(Array.from({ length: 49 }, () => [0, 0, 0] as [number, number, number]), { color: LENS_INK, width: 4 });
const fan = Array.from({ length: K }, () => polyline([[0, 0, 0], [0, 0, 0], [0, 0, 0]], { color: ROOM_INK, width: 2, opacity: 0.55 }));
const focusPlane = polyline([[0, 0, 0], [0, 0, 0]], { color: C.ochre, width: 2, dashed: true, dashSize: 0.12, gapSize: 0.1, opacity: 0.85 });
const focusDot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), flat(C.ochre));
focusDot.position.z = 0.06;
room.add(ring, knob, box, lens, focusPlane, ...sensor, ...fan, focusDot);

function pixel(k: number): { at: Vec } {
  const f = fromAngle(params.aim);
  const s = perp(f);
  const u = -WIDTH / 2 + ((k + 0.5) * WIDTH) / NPIX;
  return { at: add(add(cam, f, -DEPTH), s, u) };
}

// The graph (local: x 0..3.05, y 0..1.9).
const graph = new THREE.Group();
roomView.add(graph);
const G = { x0: 0, x1: 3.05, y0: 0, y1: 1.9 };
const gx = (nm: number) => G.x0 + ((nm - WL0) / (WL1 - WL0)) * (G.x1 - G.x0);
const gy = (h: number) => G.y0 + Math.min(h, 1) * (G.y1 - G.y0);
graph.add(polyline([[G.x0, G.y0, 0], [G.x1, G.y0, 0]], { color: C.slate, width: 2 }));
for (const nm of [400, 500, 600, 700]) {
  graph.add(polyline([[gx(nm), G.y0 - 0.08, 0], [gx(nm), G.y0, 0]], { color: C.slate, width: 2 }));
  graph.add(label(String(nm), { size: 0.15, color: C.slate, anchorX: 'center', anchorY: 'top', position: [gx(nm), G.y0 - 0.28, 0] }));
}
for (let i = 0; i < 120; i++) {
  const nm = WL0 + ((WL1 - WL0) * (i + 0.5)) / 120;
  const xyz = CMF.map((f) => f(Math.min(nm, 670)));
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(((G.x1 - G.x0) / 120) * 1.03, 0.08),
    flat(nmColour(nm), { transparent: true, opacity: Math.min(1, (xyz[0]! + xyz[1]! + xyz[2]!) * 1.6) }),
  );
  strip.position.set(gx(nm), G.y0 - 0.14, 0);
  graph.add(strip);
}
graph.add(label('the pixel’s spectrum, and the rays it averages', { size: 0.15, color: C.ash, anchorX: 'center', anchorY: 'top', position: [(G.x0 + G.x1) / 2, G.y0 - 0.5, 0] }));
const curve = polyline(Array.from({ length: NS }, () => [0, 0, 0] as [number, number, number]), { color: C.bone, width: 4 });
const parts = Array.from({ length: K }, () => polyline(Array.from({ length: NS }, () => [0, 0, 0] as [number, number, number]), { color: C.slate, width: 1.5, opacity: 0.45 }));
graph.add(...parts);
const fillGeom = new THREE.BufferGeometry();
fillGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 6), 3));
fillGeom.setIndex(Array.from({ length: NS - 1 }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]).flat());
const fillMesh = new THREE.Mesh(fillGeom, flat(C.bone, { transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
fillMesh.position.z = -0.01;
const offScale = label('off the top', { size: 0.15, color: C.ash, anchorX: 'left', anchorY: 'bottom', position: [G.x0, G.y1 + 0.08, 0] });
graph.add(curve, fillMesh, offScale);

// The image (local: x 0..3.05, centred on y = 0).
const imageG = new THREE.Group();
roomView.add(imageG);
const IMG = { x0: 0, x1: 3.05, y: 0 };
const CELL = (IMG.x1 - IMG.x0) / NPIX;
const image = Array.from({ length: NPIX }, (_, k) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 0.92, CELL * 0.92), flat(0x000000));
  m.position.set(IMG.x0 + (k + 0.5) * CELL, IMG.y, 0);
  imageG.add(m);
  return m;
});
imageG.add(polyline([[IMG.x0 - 0.04, IMG.y - CELL / 2 - 0.04, 0], [IMG.x1 + 0.04, IMG.y - CELL / 2 - 0.04, 0], [IMG.x1 + 0.04, IMG.y + CELL / 2 + 0.04, 0], [IMG.x0 - 0.04, IMG.y + CELL / 2 + 0.04, 0], [IMG.x0 - 0.04, IMG.y - CELL / 2 - 0.04, 0]], { color: C.slate, width: 2 }));
const mark = polyline(Array.from({ length: 5 }, () => [0, 0, 0] as [number, number, number]), { color: C.bone, width: 3 });
imageG.add(mark);
imageG.add(label('the image (click a pixel)', { size: 0.16, color: C.ash, anchorX: 'center', anchorY: 'top', position: [(IMG.x0 + IMG.x1) / 2, IMG.y - CELL / 2 - 0.2, 0] }));

// Reading.
const Yref = toXYZ(spectrum(() => L_REF))[1];
const GAIN = 1.6;
const spectra = Array.from({ length: NPIX }, () => new Float64Array(NS));
const each = Array.from({ length: NPIX }, () => Array.from({ length: K }, () => new Float64Array(NS)));
const colours = new Array<number>(NPIX).fill(0);
const fans: { a: Vec; hit: Vec; colour: number }[][] = Array.from({ length: NPIX }, () => []);
const focusOf: Vec[] = new Array(NPIX).fill(v(0, 0));
const lensPoint = (i: number): Vec => add(cam, perp(fromAngle(params.aim)), -params.aperture / 2 + ((i + 0.5) * params.aperture) / K);
function read(): void {
  const f = fromAngle(params.aim);
  for (let k = 0; k < NPIX; k++) {
    const { at } = pixel(k);
    const chief = unit(sub(cam, at));
    const F = add(cam, chief, params.focus / Math.max(0.2, chief.x * f.x + chief.y * f.y));
    focusOf[k] = F;
    const L = spectra[k]!;
    L.fill(0);
    fans[k] = [];
    for (let i = 0; i < K; i++) {
      const a = lensPoint(i);
      const path: Vec[] = [];
      lightAlong(a, unit(sub(a, F)), each[k]![i]!, path);
      const [x, y, z] = toXYZ(each[k]![i]!);
      fans[k]!.push({ a, hit: path[1] ?? a, colour: xyzToHex((x / Yref) * GAIN, (y / Yref) * GAIN, (z / Yref) * GAIN) });
      for (let n = 0; n < NS; n++) L[n]! += each[k]![i]![n]! / K;
    }
    const [X, Y, Z] = toXYZ(L);
    colours[k] = xyzToHex((X / Yref) * GAIN, (Y / Yref) * GAIN, (Z / Yref) * GAIN);
  }
}
function drawCamera(): void {
  const f = fromAngle(params.aim);
  const s = perp(f);
  const h = Math.max(WIDTH, params.aperture) / 2 + 0.08;
  const back = add(cam, f, -(DEPTH + 0.1));
  const A2 = params.aperture / 2;
  setPolyline(box, [pt(add(cam, s, A2 + 0.02)), pt(add(cam, s, h)), pt(add(back, s, h)), pt(add(back, s, -h)), pt(add(cam, s, -h)), pt(add(cam, s, -A2 - 0.02))]);
  setPolyline(lens, Array.from({ length: 49 }, (_, i) => {
    const th = (2 * Math.PI * i) / 48;
    return pt(add(add(cam, s, Math.max(A2, 0.01) * Math.sin(th)), f, 0.07 * Math.cos(th)), 0.05);
  }));
  lens.visible = params.aperture > 0.005;
  const c = add(cam, f, params.focus);
  setPolyline(focusPlane, [pt(add(c, s, 1.4)), pt(add(c, s, -1.4))]);
  focusPlane.computeLineDistances();
  focusPlane.visible = params.aperture > 0.005; // a pinhole has no plane in focus: everything is
  setPolyline(ring, Array.from({ length: 65 }, (_, k) => pt(add(cam, fromAngle((360 * k) / 64), RING))));
  const kp = add(cam, f, -RING);
  knob.position.set(kp.x, kp.y, 0.06);
  for (let k = 0; k < NPIX; k++) {
    const m = sensor[k]!;
    const { at } = pixel(k);
    m.position.set(at.x, at.y, 0.04);
    m.rotation.z = Math.atan2(s.y, s.x);
    m.scale.set((WIDTH / NPIX) * 0.88, 0.16, 1);
  }
}

let chosen = NPIX - 1;
function setGraph(k: number | null): void {
  graph.visible = !state.rgb;
  curve.visible = fillMesh.visible = k !== null;
  for (const p of parts) p.visible = k !== null;
  offScale.visible = false;
  if (k === null) return;
  each[k]!.forEach((S, i) => setPolyline(parts[i]!, Array.from({ length: NS }, (_, n) => [gx(nmAt(n)), gy(S[n]! / L_REF), -0.005] as [number, number, number])));
  const L = spectra[k]!;
  const pos = fillGeom.attributes.position as THREE.BufferAttribute;
  const cpts: [number, number, number][] = [];
  for (let i = 0; i < NS; i++) {
    const hh = L[i]! / L_REF;
    offScale.visible ||= hh > 1;
    cpts.push([gx(nmAt(i)), gy(hh), 0]);
    pos.setXYZ(2 * i, gx(nmAt(i)), gy(hh), 0);
    pos.setXYZ(2 * i + 1, gx(nmAt(i)), G.y0, 0);
  }
  pos.needsUpdate = true;
  setPolyline(curve, cpts);
}
function setMark(k: number | null): void {
  mark.visible = k !== null;
  if (k === null) return;
  const x = IMG.x0 + (k + 0.5) * CELL;
  const r = CELL / 2 + 0.03;
  setPolyline(mark, [[x - r, IMG.y - r, 0.01], [x + r, IMG.y - r, 0.01], [x + r, IMG.y + r, 0.01], [x - r, IMG.y + r, 0.01], [x - r, IMG.y - r, 0.01]]);
}
function drawFan(k: number | null, g: number): void {
  focusDot.visible = k !== null && params.aperture > 0.005;
  fan.forEach((line, i) => {
    line.visible = k !== null;
    if (k === null) return;
    const { at } = pixel(k);
    const { a, hit, colour } = fans[k]![i]!;
    setPolyline(line, [pt(at, 0.03), pt(a, 0.03), pt(add(a, sub(hit, a), g), 0.03)]);
    const m = line.material as unknown as { color: THREE.Color; opacity: number };
    m.color.setHex(state.rgb ? colour : ROOM_INK);
    m.opacity = state.rgb ? 0.85 : 0.55;
  });
  if (k !== null) focusDot.position.set(focusOf[k]!.x, focusOf[k]!.y, 0.06);
}
function show(t: number): void {
  const manual = !state.scan;
  const u = manual ? Infinity : (t % SCAN_DURATION) - 1;
  const k = Math.floor(u / PER_PIXEL);
  const f = u / PER_PIXEL - k;
  const active = manual ? chosen : k >= 0 && k < NPIX ? k : k >= NPIX ? NPIX - 1 : null;
  for (let j = 0; j < NPIX; j++) {
    const done = manual || j < k || (j === k && f > 0.5);
    const c = done ? colours[j]! : 0x000000;
    (sensor[j]!.material as THREE.MeshBasicMaterial).color.setHex(c);
    (image[j]!.material as THREE.MeshBasicMaterial).color.setHex(c);
  }
  drawFan(active, active === null ? 0 : manual || active < k ? 1 : Math.min(1, f / 0.45));
  setGraph(active !== null && (manual || active < k || f > 0.45) ? active : null);
  setMark(active);
}
const endScan = () => {
  if (!state.scan) return;
  state.scan = false;
  scanCtl.show(false);
};
const reread = () => {
  endScan();
  read();
  drawCamera();
  show(stage.t);
};

// Dragging: the body moves the camera, the knob turns it; a click on the image picks a pixel.
const toRoom = (p: THREE.Vector3): Vec => v((p.x - room.position.x) / ROOM_SCALE, (p.y - room.position.y) / ROOM_SCALE);
const toWorld = (q: Vec) => new THREE.Vector3(room.position.x + q.x * ROOM_SCALE, room.position.y + q.y * ROOM_SCALE, 0);
const inside = (p: Vec) => Math.abs(p.x) < ROOM_HALF.x - 0.6 && Math.abs(p.y) < ROOM_HALF.y - 0.6;
drag.add({
  get: () => toWorld(add(cam, fromAngle(params.aim), -DEPTH / 2)),
  set: (p) => {
    const q = add(toRoom(p), fromAngle(params.aim), DEPTH / 2);
    if (inside(q)) cam = q;
    reread();
  },
  enabled: () => state.view === 'room',
  pick: 36,
});
drag.add({
  get: () => toWorld(add(cam, fromAngle(params.aim), -RING)),
  set: (p) => {
    const q = toRoom(p);
    params.aim = ((Math.atan2(cam.y - q.y, cam.x - q.x) * 180) / Math.PI + 360) % 360;
    reread();
  },
  enabled: () => state.view === 'room',
  pick: 26,
});
stage.canvas.addEventListener('pointerdown', (e) => {
  if (state.view !== 'room') return;
  const r = stage.canvas.getBoundingClientRect();
  const w = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0).unproject(stage.camera);
  const x = w.x - imageG.position.x;
  const y = w.y - imageG.position.y;
  if (Math.abs(y - IMG.y) < CELL / 2 + 0.05 && x > IMG.x0 && x < IMG.x1) {
    chosen = Math.min(NPIX - 1, Math.floor((x - IMG.x0) / CELL));
    endScan();
    show(stage.t);
  }
});

// =====================================================================================
// The cartoon (camera-cartoon)
// =====================================================================================
const CK = 6;
const SENSOR = { x: -4.5, half: 0.72 };
const LENS = { x: -2.6, half: 0.32 };
const FOCUS_X = 2.2;
const FAR_X = 5.2;
const PER = 0.55;
const CARTOON_DURATION = NPIX * PER + 2;
const pixY = (j: number) => SENSOR.half - ((j + 0.5) * 2 * SENSOR.half) / NPIX;
const focusY = (j: number) => pixY(j) * ((FOCUS_X - LENS.x) / (SENSOR.x - LENS.x));
const lensY = (k: number) => -LENS.half + ((k + 0.5) * 2 * LENS.half) / CK;
const BOX = { x0: SENSOR.x - 0.12, x1: LENS.x, half: SENSOR.half + 0.3 };
const EMPTY = PAPER ? 0xd9d5cc : 0x2a2a2a;
cartoonView.add(polyline([[BOX.x1, LENS.half + 0.06, 0], [BOX.x1, BOX.half, 0], [BOX.x0, BOX.half, 0], [BOX.x0, -BOX.half, 0], [BOX.x1, -BOX.half, 0], [BOX.x1, -LENS.half - 0.06, 0]], { color: C.bone, width: 3 }));
const cPixels = Array.from({ length: NPIX }, (_, j) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, ((2 * SENSOR.half) / NPIX) * 0.86), flat(EMPTY));
  m.position.set(SENSOR.x, pixY(j), 0.02);
  cartoonView.add(m);
  return m;
});
{
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const t = -1 + (2 * i) / 40;
    pts.push([LENS.x + 0.09 * Math.sqrt(1 - t * t), LENS.half * t, 0.03]);
  }
  for (let i = 40; i >= 0; i--) {
    const t = -1 + (2 * i) / 40;
    pts.push([LENS.x - 0.09 * Math.sqrt(1 - t * t), LENS.half * t, 0.03]);
  }
  cartoonView.add(polyline(pts, { color: C.blue, width: 2.5 }));
}
cartoonView.add(polyline([[FOCUS_X, -2.2, -0.1], [FOCUS_X, 2.2, -0.1]], { color: C.slate, width: 1.5, dashed: true, dashSize: 0.08, gapSize: 0.08 }));
cartoonView.add(label('pixels', { size: 0.18, color: C.ash, anchorX: 'center', anchorY: 'top', position: [SENSOR.x, -BOX.half - 0.12, 0] }));
cartoonView.add(label('lens', { size: 0.18, color: C.ash, anchorX: 'center', anchorY: 'top', position: [LENS.x, -BOX.half - 0.12, 0] }));
cartoonView.add(label('in focus', { size: 0.16, color: C.slate, anchorX: 'center', anchorY: 'top', position: [FOCUS_X, -2.28, 0] }));
cartoonView.add(label('the scene', { size: 0.2, color: C.ash, anchorX: 'right', anchorY: 'bottom', position: [FAR_X, 2.3, 0] }));
function cArrow(color: number): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.2, -0.07, 0, 0.2, 0.07, 0], 3));
  return new THREE.Mesh(g, flat(color, { transparent: true }));
}
const cFans = Array.from({ length: NPIX }, (_, j) => {
  const g = new THREE.Group();
  const lines = Array.from({ length: CK }, (_, k) => {
    const a: [number, number] = [LENS.x, lensY(k)];
    const f: [number, number] = [FOCUS_X, focusY(j)];
    const dir = [f[0] - a[0], f[1] - a[1]];
    const far: [number, number] = [FAR_X, a[1] + (dir[1]! * (FAR_X - a[0])) / dir[0]!];
    const line = polyline([[SENSOR.x + 0.08, pixY(j), 0], [a[0], a[1], 0], [far[0], far[1], 0]], { color: C.ochre, width: 1.6, opacity: 1 });
    const head = cArrow(C.ochre);
    const hx = 4.3;
    head.position.set(hx, a[1] + (dir[1]! * (hx - a[0])) / dir[0]!, 0.05);
    head.rotation.z = Math.atan2(dir[1]!, dir[0]!);
    g.add(line, head);
    return { line, head };
  });
  cartoonView.add(g);
  return { g, lines };
});
const setCFan = (j: number, op: number) => {
  cFans[j]!.g.visible = op > 0;
  for (const { line, head } of cFans[j]!.lines) {
    const m = line.material as unknown as { opacity: number; transparent: boolean };
    m.opacity = op;
    m.transparent = true;
    head.visible = op === 1;
  }
};
const sceneColour = (j: number) => new THREE.Color().setHSL(0.08 + 0.5 * (j / NPIX), 0.45, 0.35 + 0.25 * Math.sin((j / NPIX) * Math.PI * 2) ** 2);
function frameCartoon(t: number): void {
  const cur = Math.min(NPIX, Math.floor(t / PER));
  const empty = new THREE.Color(EMPTY);
  for (let j = 0; j < NPIX; j++) {
    setCFan(j, j < cur ? 0.14 : j === cur ? 1 : 0);
    const c = j <= cur && cur < NPIX + 1 ? (j < cur || cur === NPIX ? sceneColour(j) : sceneColour(j).clone().lerp(empty, 1 - ((t / PER) % 1))) : empty;
    (cPixels[j]!.material as THREE.MeshBasicMaterial).color.copy(c);
  }
}

// =====================================================================================
// Controls, layout, frames
// =====================================================================================
bar.chips<View>(['room', 'cartoon'], state.view, (vw) => {
  state.view = vw;
  roomView.visible = vw === 'room';
  cartoonView.visible = vw === 'cartoon';
  for (const c of roomCtls) c.style.display = vw === 'room' ? '' : 'none';
  stage.duration = vw === 'room' ? SCAN_DURATION : CARTOON_DURATION;
  stage.t = 0;
  layout(page.aspect());
}, { room: 'in the room', cartoon: 'cartoon' });
bar.sep();
const focusCtl = bar.slider('focus', { min: 0.8, max: 9, step: 0.05, value: params.focus }, (x) => {
  params.focus = x;
  reread();
});
const apCtl = bar.slider('aperture', { min: 0, max: 1.6, step: 0.01, value: params.aperture, format: (x) => (x < 0.005 ? 'pinhole' : x.toFixed(2)) }, (x) => {
  params.aperture = x;
  reread();
});
const rgbCtl = bar.chips<'spectrum' | 'rgb'>(['spectrum', 'rgb'], 'spectrum', (m) => {
  state.rgb = m === 'rgb';
  layout(page.aspect());
  show(stage.t);
}, { rgb: 'RGB' });
const scanCtl = bar.toggle('scan', true, (on) => {
  state.scan = on;
  stage.t = 0;
  show(0);
});
const roomCtls = [focusCtl.el, apCtl.el, rgbCtl.el, scanCtl.el];

function layout(aspect: number): void {
  const tall = isTall(aspect);
  if (state.view === 'cartoon') {
    stage.setContent(5.4, tall ? 3.2 : 2.6);
    cartoonView.position.set(-0.3, 0, 0);
    return;
  }
  if (tall) {
    room.position.set(0, 1.75, 0);
    graph.position.set(-1.52, -1.35, 0);
    imageG.position.set(-1.52, state.rgb ? -1.6 : -2.95, 0);
    stage.setContent(3.6, 3.75);
  } else {
    room.position.set(-1.75, 0, 0);
    graph.position.set(2.0, 0.45, 0);
    imageG.position.set(2.0, state.rgb ? 0 : -1.25, 0);
    stage.setContent(5.3, 2.2);
  }
}
page.onLayout(layout);

stage.duration = SCAN_DURATION;
read();
drawCamera();
stage.frame((t) => {
  if (state.view === 'room') show(t);
  else frameCartoon(t);
});
stage.start();
