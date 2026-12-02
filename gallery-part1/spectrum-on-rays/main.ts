/**
 * A spectrum on every ray.
 *
 * Gallery build consolidating the talk's light-field-room (with its ?rgb
 * mode) and beam-spectrum (with its lamp choice). See those files for the
 * full notes; in short:
 *
 * The room: the beam room at equilibrium (src/beamroom.ts, read here from the
 * baked beamroom-eq.bin beside the page). The room is coloured by the light
 * in it (scalar fluence through the CIE observer, tone-mapped about a typical
 * lit level: a readability choice). The probe is a point and a direction; the
 * graph is the spectrum of the light through that point travelling that way,
 * read back as a light field is read: follow the ray backwards to the surface
 * it left. The graph's scale is set by the brightest walls under the current
 * lamp, so the lamp and the mirrors' views of it run off the top (marked).
 * "RGB" replaces the spectrum by three numbers and the pixel's colour.
 *
 * Changing the lamp is exact, not a re-render: light transport here acts
 * wavelength by wavelength, so the room under lamp S is the traced room with
 * each wavelength scaled by S / SUN (_shell/lamps.ts). The fluence image is
 * integrated over wavelength, so it was baked once per lamp (same paths).
 * Lamps are scaled to equal luminance.
 *
 * One ray: the electric field at a point of the beam against time, its
 * decomposition into one sinusoid per wavelength (amplitudes the square roots
 * of the spectrum, phases fixed and random), and the spectrum drawn sideways
 * as the rows appear; the rays take the colour under the bar, then settle to
 * the colour of the whole spectrum. Optical frequencies drawn slowed; only
 * their ratios are real. Walls black, as on the ray slide.
 *
 * Opens on the room, the probe slowly turning; grab it to stop.
 */

import * as THREE from 'three';
import { C, ROOM_INK, flat, PAPER } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline } from '@/lines';
import { label, setText } from '@/text';
import { CMF, xyzToHex } from '@/response';
import {
  type Vec, v, add, fromAngle, WL0, WL1, NS, nmAt, spectrum, nmColour, toXYZ, ROOM_HALF, ROOM_R, segs,
  lightAlong, drawRoom, outgoing, setLamp, LAMP_SPECTRUM, type LampName, NEON_LINES,
} from '../_shell/beamroom';

const page = createPage({
  title: 'A spectrum on every ray',
  caption: 'Light is a function on rays, valued in spectra. Drag the probe through the room.',
});
const { stage, bar, drag } = page;

type View = 'room' | 'ray';
type Lamp = LampName;
const state = { view: 'room' as View, lamp: 'sun' as Lamp, rgb: false, sweep: true, direction: 20, wavelength: 550, manual: false };
let probe = v(-2.4, -1.15);

const roomView = new THREE.Group();
const rayView = new THREE.Group();
stage.add(roomView, rayView);
rayView.visible = false;

// =====================================================================================
// The room
// =====================================================================================
const ROOM_SCALE = 0.66;
const room = new THREE.Group();
room.scale.setScalar(ROOM_SCALE);
roomView.add(room);
const roomArt = new THREE.Group();
room.add(roomArt);
function paintRoom(): void {
  for (const c of [...roomArt.children]) {
    roomArt.remove(c);
    c.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material & { map?: THREE.Texture };
      mat?.map?.dispose();
      mat?.dispose?.();
    });
  }
  drawRoom(roomArt, { wallInk: PAPER ? 0x9aa3ab : C.slate });
}

// The probe: a point, a dial round it, and an arrow out of it, in the room's light ink.
const DIAL = 0.42;
const ARROW = 1.0;
const probeDot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), flat(ROOM_INK));
const dial = polyline(Array.from({ length: 49 }, () => [0, 0, 0] as [number, number, number]), { color: ROOM_INK, width: 3 });
const arrowShaft = polyline([[0, 0, 0], [0, 0, 0]], { color: ROOM_INK, width: 5 });
const arrowHead = new THREE.Mesh(
  (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.26, 0, -0.15, -0.05, 0, 0.15, -0.05, 0], 3));
    return g;
  })(),
  flat(ROOM_INK),
);
probeDot.position.z = arrowHead.position.z = 0.03;
room.add(dial, arrowShaft, arrowHead, probeDot);

// The graph (local coordinates: x 0..3.05, y 0..2.4 the plot).
const graph = new THREE.Group();
roomView.add(graph);
const G = { x0: 0, x1: 3.05, y0: 0, y1: 2.4 };
const gx = (nm: number) => G.x0 + ((nm - WL0) / (WL1 - WL0)) * (G.x1 - G.x0);
const gy = (h: number) => G.y0 + Math.min(h, 1) * (G.y1 - G.y0);
const specGroup = new THREE.Group();
graph.add(specGroup);
specGroup.add(polyline([[G.x0, G.y0, 0], [G.x1, G.y0, 0]], { color: C.slate, width: 2 }));
for (const nm of [400, 500, 600, 700]) {
  specGroup.add(polyline([[gx(nm), G.y0 - 0.08, 0], [gx(nm), G.y0, 0]], { color: C.slate, width: 2 }));
  specGroup.add(label(String(nm), { size: 0.15, color: C.slate, anchorX: 'center', anchorY: 'top', position: [gx(nm), G.y0 - 0.28, 0] }));
}
function spectrumStrip(group: THREE.Group, x0: number, x1: number, y: number, n = 120): void {
  for (let i = 0; i < n; i++) {
    const nm = WL0 + ((WL1 - WL0) * (i + 0.5)) / n;
    const xyz = CMF.map((f) => f(Math.min(nm, 670)));
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(((x1 - x0) / n) * 1.03, 0.08),
      flat(nmColour(nm), { transparent: true, opacity: Math.min(1, (xyz[0]! + xyz[1]! + xyz[2]!) * 1.6) }),
    );
    strip.position.set(x0 + ((x1 - x0) * (i + 0.5)) / n, y, 0);
    group.add(strip);
  }
}
spectrumStrip(specGroup, G.x0, G.x1, G.y0 - 0.14);
specGroup.add(label('spectrum of the light along the arrow', { size: 0.16, color: C.ash, anchorX: 'center', anchorY: 'top', position: [(G.x0 + G.x1) / 2, G.y0 - 0.5, 0] }));
const curve = polyline(Array.from({ length: NS }, () => [0, 0, 0] as [number, number, number]), { color: C.bone, width: 4 });
const fillGeom = new THREE.BufferGeometry();
fillGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 6), 3));
fillGeom.setIndex(Array.from({ length: NS - 1 }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]).flat());
const fillMesh = new THREE.Mesh(fillGeom, flat(C.bone, { transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
fillMesh.position.z = -0.01;
// Neon's spectrum is lines: drawn as stems, one per sample of the room's 10 nm grid.
const stems = Array.from({ length: NS }, () => polyline([[0, 0, 0], [0, 0, 0]], { color: C.bone, width: 4 }));
const offScale = label('off the top', { size: 0.15, color: C.ash, anchorX: 'left', anchorY: 'bottom', position: [G.x0, G.y1 + 0.08, 0] });
specGroup.add(curve, fillMesh, offScale, ...stems);

// The pixel's colour (top right of the graph; big in RGB).
const swatch = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), flat(0x000000));
const swatchEdge = polyline([[-0.21, -0.21, 0.01], [0.21, -0.21, 0.01], [0.21, 0.21, 0.01], [-0.21, 0.21, 0.01], [-0.21, -0.21, 0.01]], { color: C.slate, width: 1.5 });
const swatchG = new THREE.Group();
swatchG.add(swatch, swatchEdge);
graph.add(swatchG);

// RGB: three bars and the pixel's colour in place of the graph.
const RGBW = { x0: -0.05, w: 0.48, gap: 0.2 };
const RGB_COLORS = PAPER ? [C.rust, C.moss, C.blue] : [0xd9654b, 0x7cb565, 0x6d9fd4];
const rgbGroup = new THREE.Group();
graph.add(rgbGroup);
const rgbBars = RGB_COLORS.map((color, c) => {
  const x = RGBW.x0 + c * (RGBW.w + RGBW.gap) + RGBW.w / 2;
  const barM = new THREE.Mesh(new THREE.PlaneGeometry(RGBW.w, 1), flat(color));
  const value = label('', { size: 0.15, color: C.bone, anchorX: 'center', anchorY: 'bottom', position: [x, 0, 0] });
  const name = label('RGB'[c]!, { size: 0.2, color, anchorX: 'center', anchorY: 'top', position: [x, G.y0 - 0.1, 0] });
  rgbGroup.add(barM, value, name);
  return { bar: barM, value, x };
});
rgbGroup.add(polyline([[RGBW.x0 - 0.15, G.y0, 0], [RGBW.x0 + 3 * RGBW.w + 2 * RGBW.gap + 0.15, G.y0, 0]], { color: C.slate, width: 2 }));
rgbGroup.add(label('pixel colour', { size: 0.17, color: C.ash, anchorX: 'center', anchorY: 'top', position: [2.6, G.y0 - 0.1, 0] }));
/** Linear sRGB from XYZ. */
const linRGB = (X: number, Y: number, Z: number) => [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];

function setRgbMode(on: boolean): void {
  specGroup.visible = !on;
  rgbGroup.visible = on;
  if (on) {
    swatchG.scale.setScalar(2.2);
    swatchG.position.set(2.6, G.y0 + 0.47, 0);
  } else {
    swatchG.scale.setScalar(1);
    swatchG.position.set(G.x1 - 0.21, G.y1 + 0.42, 0);
  }
}

/** The graph's scale under the current lamp: a bright-but-ordinary wall (90th percentile of the walls' peaks). */
let lRef = 1;
function computeRef(): void {
  const tmp = new Float64Array(NS);
  const peaks: number[] = [];
  for (const s of segs) if (s.bin >= 0) {
    outgoing(s, tmp);
    peaks.push(Math.max(...tmp));
  }
  peaks.sort((a, b) => a - b);
  lRef = peaks[Math.floor(peaks.length * 0.9)]!;
}

const Lp = new Float64Array(NS);
function updateProbe(): void {
  const w = fromAngle(state.direction);
  lightAlong(probe, w, Lp, []);
  probeDot.position.set(probe.x, probe.y, 0.03);
  const tip = add(probe, w, ARROW);
  setPolyline(arrowShaft, [[probe.x, probe.y, 0.02], [tip.x, tip.y, 0.02]]);
  arrowHead.position.set(tip.x, tip.y, 0.03);
  arrowHead.rotation.z = Math.atan2(w.y, w.x) - Math.PI / 2;
  setPolyline(dial, Array.from({ length: 49 }, (_, k) => {
    const q = add(probe, fromAngle((360 * k) / 48), DIAL);
    return [q.x, q.y, 0.02] as [number, number, number];
  }));
  const neon = state.lamp === 'neon';
  const pos = fillGeom.attributes.position as THREE.BufferAttribute;
  let over = false;
  const cpts: [number, number, number][] = [];
  for (let i = 0; i < NS; i++) {
    const h = Lp[i]! / lRef;
    over ||= h > 1;
    cpts.push([gx(nmAt(i)), gy(h), 0]);
    pos.setXYZ(2 * i, gx(nmAt(i)), gy(h), 0);
    pos.setXYZ(2 * i + 1, gx(nmAt(i)), G.y0, 0);
    stems[i]!.visible = neon && h > 0.004;
    if (neon) setPolyline(stems[i]!, [[gx(nmAt(i)), G.y0, 0], [gx(nmAt(i)), gy(h), 0]]);
  }
  pos.needsUpdate = true;
  setPolyline(curve, cpts);
  curve.visible = fillMesh.visible = !neon;
  offScale.visible = over;
  const [X, Y, Z] = toXYZ(Lp);
  const Yref = toXYZ(spectrum(() => lRef))[1];
  const k = 1.6 / Yref;
  (swatch.material as THREE.MeshBasicMaterial).color.setHex(xyzToHex(X * k, Y * k, Z * k));
  if (state.rgb) {
    const rgb = linRGB(X * k, Y * k, Z * k);
    rgbBars.forEach((b, c) => {
      const val = Math.max(0, rgb[c]!);
      const h = Math.max(1e-3, Math.min(val, 1) * (G.y1 - G.y0));
      b.bar.scale.y = h;
      b.bar.position.set(b.x, G.y0 + h / 2, 0);
      b.value.position.set(b.x, G.y0 + h + 0.06, 0);
      setText(b.value, val > 1 ? 'off the top' : val.toFixed(2));
    });
  }
}

// Dragging the probe: the point moves it, the arrow's tip turns it.
const toRoom = (p: THREE.Vector3): Vec => v((p.x - roomView.position.x - room.position.x) / ROOM_SCALE, (p.y - roomView.position.y - room.position.y) / ROOM_SCALE);
const toWorld = (q: Vec) => new THREE.Vector3(roomView.position.x + room.position.x + q.x * ROOM_SCALE, roomView.position.y + room.position.y + q.y * ROOM_SCALE, 0);
const inside = (p: Vec) => {
  const hx = ROOM_HALF.x - ROOM_R;
  const hy = ROOM_HALF.y - ROOM_R;
  return Math.hypot(Math.max(Math.abs(p.x) - hx, 0), Math.max(Math.abs(p.y) - hy, 0)) < ROOM_R - 0.15;
};
const stopSweep = () => {
  state.sweep = false;
  sweepCtl.show(false);
};
drag.add({
  get: () => toWorld(add(probe, fromAngle(state.direction), ARROW)),
  set: (p) => {
    stopSweep();
    const q = toRoom(p);
    state.direction = ((Math.atan2(q.y - probe.y, q.x - probe.x) * 180) / Math.PI + 360) % 360;
    updateProbe();
  },
  enabled: () => state.view === 'room',
  pick: 30,
});
drag.add({
  get: () => toWorld(probe),
  set: (p) => {
    stopSweep();
    const q = toRoom(p);
    if (inside(q)) probe = q;
    updateProbe();
  },
  enabled: () => state.view === 'room',
  pick: 26,
});

// =====================================================================================
// One ray (beam-spectrum)
// =====================================================================================
const BEAM_SCALE = 0.5;
const beamRoom = new THREE.Group();
beamRoom.scale.setScalar(BEAM_SCALE);
const decomp = new THREE.Group();
rayView.add(beamRoom, decomp);

const SOURCE = { center: v(-4.55, 1.75), axis: fromAngle(-24), waist: 0.42 };
const FLAT = { mid: v(1.29, -0.85), dir: fromAngle(18), half: 1.15 };
const ARC = { c: v(-0.104, 0.135), r: 3.4, a0: (13 * Math.PI) / 180, a1: (47 * Math.PI) / 180 };
const perp = (a: Vec): Vec => v(-a.y, a.x);
const unit = (a: Vec): Vec => {
  const m = Math.hypot(a.x, a.y) || 1;
  return v(a.x / m, a.y / m);
};
const roomLine = (pts: Vec[], color: number, width: number, opacity = 1) => {
  const l = polyline(pts.map((p) => [p.x, p.y, 0] as [number, number, number]), { color, width, opacity });
  beamRoom.add(l);
  return l;
};
// The room, dark (walls black, as on the ray slide), its mirrors and the housing.
{
  const outline: Vec[] = [];
  const corners: [number, number, number][] = [
    [ROOM_HALF.x - ROOM_R, ROOM_HALF.y - ROOM_R, 0],
    [-(ROOM_HALF.x - ROOM_R), ROOM_HALF.y - ROOM_R, 90],
    [-(ROOM_HALF.x - ROOM_R), -(ROOM_HALF.y - ROOM_R), 180],
    [ROOM_HALF.x - ROOM_R, -(ROOM_HALF.y - ROOM_R), 270],
  ];
  for (const [cx, cy, a0] of corners)
    for (let k = 0; k <= 8; k++) {
      const a = ((a0 + (90 * k) / 8) * Math.PI) / 180;
      outline.push(v(cx + ROOM_R * Math.cos(a), cy + ROOM_R * Math.sin(a)));
    }
  const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, p.y)));
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), flat(0x111214));
  floor.position.z = -0.05;
  beamRoom.add(floor);
  outline.push(outline[0]!);
  roomLine(outline, 0x5d6670, 4);
  roomLine([add(FLAT.mid, FLAT.dir, -FLAT.half), add(FLAT.mid, FLAT.dir, FLAT.half)], 0x9aa3ab, 5);
  const arc: Vec[] = [];
  for (let k = 0; k <= 40; k++) {
    const a = ARC.a0 + ((ARC.a1 - ARC.a0) * k) / 40;
    arc.push(v(ARC.c.x + ARC.r * Math.cos(a), ARC.c.y + ARC.r * Math.sin(a)));
  }
  roomLine(arc, 0x9aa3ab, 5);
  const A = SOURCE.axis;
  const N = perp(A);
  const at = (x: number, y: number) => add(add(SOURCE.center, A, x), N, y);
  roomLine([at(0.18, 0.95), at(-0.3, 0.95), at(-0.3, -0.95), at(0.18, -0.95)], 0x9aa3ab, 5);
}
/** Nearest mirror hit along o + t d: the flat one (0) or the arc (1), skipping `skip`. */
function mirrorHit(o: Vec, d: Vec, skip: number): { t: number; p: Vec; n: Vec; index: number } | null {
  let best: { t: number; p: Vec; n: Vec; index: number } | null = null;
  if (skip !== 0) {
    const a = add(FLAT.mid, FLAT.dir, -FLAT.half);
    const ex = FLAT.dir.x * 2 * FLAT.half;
    const ey = FLAT.dir.y * 2 * FLAT.half;
    const den = d.x * ey - d.y * ex;
    if (Math.abs(den) > 1e-12) {
      const rx = a.x - o.x;
      const ry = a.y - o.y;
      const t = (rx * ey - ry * ex) / den;
      const u = (rx * d.y - ry * d.x) / den;
      if (t > 1e-4 && u >= 0 && u <= 1) best = { t, p: add(o, d, t), n: perp(FLAT.dir), index: 0 };
    }
  }
  if (skip !== 1) {
    const ox = o.x - ARC.c.x;
    const oy = o.y - ARC.c.y;
    const b = ox * d.x + oy * d.y;
    const disc = b * b - (ox * ox + oy * oy - ARC.r * ARC.r);
    if (disc >= 0)
      for (const t of [-b - Math.sqrt(disc), -b + Math.sqrt(disc)]) {
        if (t <= 1e-4 || (best && t >= best.t)) continue;
        const p = add(o, d, t);
        const ang = Math.atan2(p.y - ARC.c.y, p.x - ARC.c.x);
        if (ang < ARC.a0 || ang > ARC.a1) continue;
        const rad = unit(v(p.x - ARC.c.x, p.y - ARC.c.y));
        best = { t, p, n: v(-rad.x, -rad.y), index: 1 };
      }
  }
  return best;
}
function traceRay(start: Vec): Vec[] {
  const pts = [start];
  let o = start;
  let d = SOURCE.axis;
  let skip = -1;
  for (let i = 0; i < 4; i++) {
    const h = mirrorHit(o, d, skip);
    if (!h) {
      const tx = d.x > 1e-9 ? (ROOM_HALF.x - o.x) / d.x : d.x < -1e-9 ? (-ROOM_HALF.x - o.x) / d.x : 1e9;
      const ty = d.y > 1e-9 ? (ROOM_HALF.y - o.y) / d.y : d.y < -1e-9 ? (-ROOM_HALF.y - o.y) / d.y : 1e9;
      pts.push(add(o, d, Math.max(0, Math.min(tx, ty))));
      break;
    }
    pts.push(h.p);
    const c = d.x * h.n.x + d.y * h.n.y;
    d = unit(v(d.x - 2 * c * h.n.x, d.y - 2 * c * h.n.y));
    o = h.p;
    skip = h.index;
  }
  return pts;
}
const RAYS = 21;
const SPREAD = 0.85;
const rayLines: ReturnType<typeof roomLine>[] = [];
let central: Vec[] = [];
for (let i = 0; i < RAYS; i++) {
  const s = ((i / (RAYS - 1)) * 2 - 1) * SPREAD * SOURCE.waist;
  const path = traceRay(add(SOURCE.center, perp(SOURCE.axis), s));
  if (i === (RAYS - 1) / 2) central = path;
  rayLines.push(roomLine(path, 0xffffff, 3, 0.5));
}
{
  const PROBE = add(central[1]!, v(central[2]!.x - central[1]!.x, central[2]!.y - central[1]!.y), 0.5);
  const ring: Vec[] = [];
  for (let k = 0; k <= 32; k++) ring.push(add(PROBE, fromAngle((360 * k) / 32), 0.3));
  roomLine(ring, ROOM_INK, 4);
}

// Spectra of the lamps, continuous (beam-spectrum's definitions).
function planckC(nm: number, T: number): number {
  const l = nm * 1e-9;
  return 1 / (l ** 5 * (Math.exp(1.4388e-2 / (l * T)) - 1));
}
const blackbody = (T: number) => {
  let m = 0;
  for (let nm = WL0; nm <= WL1; nm += 1) m = Math.max(m, planckC(nm, T));
  return (nm: number) => planckC(nm, T) / m;
};
const BULB = blackbody(2700);
const SUNC = blackbody(5800);
const LED = (nm: number) => Math.exp(-(((nm - 450) / 11) ** 2) / 2) + 0.62 * Math.exp(-(((nm - 565) / 48) ** 2) / 2);
const smoothAt = (lamp: Lamp, nm: number) => (lamp === 'sun' ? SUNC(nm) : lamp === 'led' ? LED(nm) : BULB(nm));
const ROWS = 30;
const rowsOf = (lamp: Lamp): [number, number][] =>
  lamp === 'neon'
    ? NEON_LINES
    : Array.from({ length: ROWS }, (_, i) => {
        const nm = WL0 + 6 + ((WL1 - WL0 - 12) * i) / (ROWS - 1);
        return [nm, smoothAt(lamp, nm)] as [number, number];
      });
const brightnessAt = (lamp: Lamp, nm: number) =>
  lamp !== 'neon' ? smoothAt(lamp, nm) : NEON_LINES.reduce((m, [l, h]) => (Math.abs(l - nm) < 1.2 ? Math.max(m, h) : m), 0);
function mixColour(lamp: Lamp): number {
  const xyz = [0, 0, 0];
  const add3 = (nm: number, h: number) => CMF.forEach((f, c) => (xyz[c]! += f(Math.min(nm, 670)) * h));
  if (lamp === 'neon') for (const [nm, h] of NEON_LINES) add3(nm, h);
  else for (let nm = WL0; nm <= WL1; nm += 2) add3(nm, smoothAt(lamp, nm));
  const m = Math.max(...xyz) || 1;
  return xyzToHex(xyz[0]! / m, xyz[1]! / m, xyz[2]! / m);
}

// Left: the signal, its rows, and the spectrum sideways (local coordinates).
const D = { x0: 0, x1: 3.1, sigY: 4.9, top: 4.3, bottom: 0, samples: 360 };
const SPEC = { x0: 3.6, x1: 4.75 };
const yOf = (nm: number) => D.top + ((nm - WL0) / (WL1 - WL0)) * (D.bottom - D.top);
const CYCLES = 4000;
const phaseOf = (k: number) => {
  let h = Math.imul(k + 0x2c1b3c6d, 0x297a2d39);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967296) * 2 * Math.PI;
};
const sinusoid = (nm: number, amp: number, ph: number, t: number, x: number) => amp * Math.sin(2 * Math.PI * (CYCLES / nm) * (x - 0.1 * t) + ph);
const xs = Array.from({ length: D.samples }, (_, i) => i / (D.samples - 1));
const X = (x: number) => D.x0 + x * (D.x1 - D.x0);
const signal = polyline(Array.from({ length: D.samples }, () => [0, 0, 0] as [number, number, number]), { color: C.bone, width: 3 });
decomp.add(signal);
decomp.add(label('the field at the ring, against time', { size: 0.17, color: C.ash, anchorX: 'left', anchorY: 'bottom', position: [D.x0, D.sigY + 0.32, 0] }));
const MAX_ROWS = Math.max(ROWS, NEON_LINES.length);
const rowLines = Array.from({ length: MAX_ROWS }, () => polyline(Array.from({ length: D.samples }, () => [0, 0, 0] as [number, number, number]), { color: C.bone, width: 2, opacity: 0.999 }));
decomp.add(...rowLines);
decomp.add(polyline([[SPEC.x0, D.top, 0], [SPEC.x0, D.bottom, 0]], { color: C.slate, width: 2 }));
for (const nm of [400, 500, 600, 700]) {
  decomp.add(polyline([[SPEC.x0 - 0.07, yOf(nm), 0], [SPEC.x0, yOf(nm), 0]], { color: C.slate, width: 2 }));
  decomp.add(label(String(nm), { size: 0.13, color: C.slate, anchorX: 'right', anchorY: 'middle', position: [SPEC.x0 - 0.1, yOf(nm), 0] }));
}
decomp.add(label('spectrum', { size: 0.17, color: C.ash, anchorX: 'center', anchorY: 'top', position: [(SPEC.x0 + SPEC.x1) / 2, D.bottom - 0.12, 0] }));
const SAMPLES = 170;
const specCurve = polyline(Array.from({ length: SAMPLES + 1 }, () => [0, 0, 0] as [number, number, number]), { color: C.bone, width: 3 });
const specFill = new THREE.Mesh(
  (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SAMPLES + 1) * 6), 3));
    g.setIndex(Array.from({ length: SAMPLES }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]).flat());
    return g;
  })(),
  flat(C.bone, { transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
);
const neonStems = NEON_LINES.map(() => polyline([[0, 0, 0], [0, 0, 0]], { color: C.bone, width: 3 }));
decomp.add(specCurve, specFill, ...neonStems);
const sweepBar = polyline([[D.x0, 0, 0.05], [SPEC.x1 + 0.1, 0, 0.05]], { color: C.bone, width: 3, opacity: 0.999 });
decomp.add(sweepBar);

const T = { decompose: [1.2, 16.0], settle: [16.5, 18.0] };
const rampT = (t: number, [a, b]: number[]) => Math.min(1, Math.max(0, (t - a!) / (b! - a!)));
const smooth = (u: number) => u * u * (3 - 2 * u);
const RAY_DURATION = 21;
const ROOM_DURATION = 30;

function frameRay(t: number): void {
  const lamp = state.lamp;
  const rows = rowsOf(lamp);
  const sigScale = 0.13 / Math.sqrt(rows.reduce((a, [, h]) => a + h, 0) / 2);
  setPolyline(signal, xs.map((x) => [X(x), D.sigY + rows.reduce((a, [nm, h], k) => a + sinusoid(nm, Math.sqrt(h), phaseOf(k), t, x), 0) * sigScale, 0] as [number, number, number]));
  const front = state.manual ? WL1 : WL0 + (WL1 - WL0) * rampT(t, T.decompose);
  rowLines.forEach((l, k) => {
    const row = rows[k];
    l.visible = !!row && row[0] <= front;
    if (!row || !l.visible) return;
    const [nm, h] = row;
    const y = yOf(nm);
    setPolyline(l, xs.map((x) => [X(x), y + sinusoid(nm, Math.sqrt(h), phaseOf(k), t, x) * 0.055 * (lamp === 'neon' ? 0.6 : 1), 0] as [number, number, number]));
    (l.material as unknown as { color: THREE.Color }).color.setHex(nmColour(nm));
  });
  const pts: [number, number, number][] = [];
  const pos = specFill.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= SAMPLES; i++) {
    const nm = Math.min(front, WL0 + ((WL1 - WL0) * i) / SAMPLES);
    const h = lamp !== 'neon' ? smoothAt(lamp, nm) : 0;
    const x = SPEC.x0 + h * (SPEC.x1 - SPEC.x0);
    pts.push([x, yOf(nm), 0]);
    pos.setXYZ(2 * i, x, yOf(nm), -0.01);
    pos.setXYZ(2 * i + 1, SPEC.x0, yOf(nm), -0.01);
  }
  pos.needsUpdate = true;
  setPolyline(specCurve, pts);
  specCurve.visible = specFill.visible = lamp !== 'neon' && front > WL0;
  NEON_LINES.forEach(([nm, h], k) => {
    neonStems[k]!.visible = lamp === 'neon' && nm <= front;
    setPolyline(neonStems[k]!, [[SPEC.x0, yOf(nm), 0], [SPEC.x0 + h * (SPEC.x1 - SPEC.x0), yOf(nm), 0]]);
  });
  const decomposing = t >= T.decompose[0]! && t < T.decompose[1]!;
  const nm = state.manual ? state.wavelength : front;
  sweepBar.visible = state.manual || decomposing;
  setPolyline(sweepBar, [[D.x0, yOf(nm), 0.05], [SPEC.x1 + 0.1, yOf(nm), 0.05]]);
  const settle = state.manual ? 0 : smooth(rampT(t, T.settle));
  const one = new THREE.Color(state.manual || decomposing ? nmColour(nm) : 0x888888);
  const colour = one.lerp(new THREE.Color(mixColour(lamp)), settle);
  const b = state.manual || decomposing ? brightnessAt(lamp, nm) : t < T.decompose[0]! ? 0 : 1;
  for (const l of rayLines) {
    (l.material as unknown as { color: THREE.Color }).color.copy(colour);
    (l.material as unknown as { opacity: number }).opacity = t < T.decompose[0]! && !state.manual ? 0.25 : 0.08 + 0.72 * b;
  }
}

// =====================================================================================
// Controls, layout, frames
// =====================================================================================
bar.chips<View>(['room', 'ray'], state.view, (vw) => {
  state.view = vw;
  roomView.visible = vw === 'room';
  rayView.visible = vw === 'ray';
  rgbCtl.el.style.display = vw === 'room' ? '' : 'none';
  sweepCtl.el.style.display = vw === 'room' ? '' : 'none';
  wlCtl.el.style.display = vw === 'ray' ? '' : 'none';
  state.manual = false;
  stage.duration = vw === 'room' ? ROOM_DURATION : RAY_DURATION;
  stage.t = 0;
  layout(page.aspect());
}, { room: 'the room', ray: 'one ray' });
bar.sep();
bar.chips<Lamp>(['sun', 'bulb', 'led', 'neon'], state.lamp, (l) => {
  state.lamp = l;
  setLamp(l);
  computeRef();
  paintRoom();
  updateProbe();
}, { led: 'LED' });
bar.sep();
const rgbCtl = bar.chips<'spectrum' | 'rgb'>(['spectrum', 'rgb'], 'spectrum', (m) => {
  state.rgb = m === 'rgb';
  setRgbMode(state.rgb);
  updateProbe();
}, { rgb: 'RGB' });
const sweepCtl = bar.toggle('sweep', true, (on) => (state.sweep = on));
const wlCtl = bar.slider('wavelength', { min: WL0, max: WL1, step: 1, value: 550, format: (x) => `${x} nm` }, (x) => {
  state.wavelength = x;
  state.manual = true;
});
wlCtl.el.style.display = 'none';

function layout(aspect: number): void {
  const tall = isTall(aspect);
  if (state.view === 'room') {
    // Room 6.93 x 3.80 (scaled); graph 3.05 wide, ~3.6 tall with its labels and swatch.
    if (tall) {
      roomView.position.set(0, 0, 0);
      room.position.set(0, 1.55, 0);
      graph.position.set(-1.5, -2.6, 0);
      stage.setContent(3.6, 3.6);
    } else {
      roomView.position.set(0, 0, 0);
      room.position.set(-1.75, 0, 0);
      graph.position.set(2.0, -1.0, 0);
      stage.setContent(5.3, 2.25);
    }
  } else if (tall) {
    beamRoom.position.set(0, 2.95, 0);
    decomp.position.set(-2.4, -4.1, 0);
    stage.setContent(2.75, 4.45);
  } else {
    beamRoom.position.set(2.62, 0.6, 0);
    decomp.position.set(-5.05, -2.55, 0);
    stage.setContent(5.3, 2.95);
  }
}
page.onLayout(layout);

stage.duration = ROOM_DURATION;
computeRef();
paintRoom();
setRgbMode(false);
updateProbe();
const START_DIR = state.direction;
stage.frame((t) => {
  if (state.view === 'room') {
    if (state.sweep && !drag.dragging) {
      state.direction = (START_DIR + (360 * t) / ROOM_DURATION) % 360;
      updateProbe();
    }
  } else frameRay(t);
});
stage.start();
