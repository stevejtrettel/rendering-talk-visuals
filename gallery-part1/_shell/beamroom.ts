/**
 * The beam room's equilibrium light, for the gallery pages: src/beamroom.ts,
 * copied (the talk's file is not edited) and trimmed to what the pages read,
 * with a lamp that can be changed. See src/beamroom.ts for what is computed.
 */

import * as THREE from 'three';
import { C } from './style';
import { polyline } from '@/lines';
import { CMF, xyzToHex } from '@/response';
import {
  type Vec,
  type Seg,
  v,
  add,
  sub,
  dot,
  perp,
  unit,
  fromAngle,
  reflect,
  NS,
  nmAt,
  spectrum,
  SUN,
  MIRROR_R,
  ROOM_HALF,
  ROOM_R,
  SOURCE,
  segs,
  binLength,
  FLAT,
  arcPts,
  A,
  N,
  HOUSING,
  EPS,
  hit,
  toXYZ,
} from '../../src/beamscene';
export * from '../../src/beamscene';
import { GW, GH, CELL, GRID_SIZE } from '../../src/beamtrace';
import { type Eq, unpackEq } from './beambake';
import { LAMPS, LAMP_SPECTRUM, NEON_LINES, type LampName } from './lamps';
export { LAMPS, LAMP_SPECTRUM, NEON_LINES, type LampName };

// --- The equilibrium, baked ----------------------------------------------------------
// Gallery copy of src/beamroom.ts. The talk reads public/beamroom.bin (every
// bounce term, 7.4 MB) from document.baseURI, which in the talk's dist-web
// layout pointed at the wrong folder and fell back, silently, to a 3 s trace.
// Here the slim bake (beambake.ts: irradiance + the equilibrium fluence under
// each lamp, 1.5 MB) ships beside each page's index.html as beamroom-eq.bin,
// and is fetched relative to the page. If it is missing, the page says so in
// the console and traces the room itself (every lamp, ~12 s).
export let bakedFrom: 'file' | 'trace' = 'file';
const eq: Eq = await (async () => {
  try {
    const res = await fetch(new URL('beamroom-eq.bin', document.baseURI));
    if (res.ok) {
      const t = unpackEq(await res.arrayBuffer());
      if (t) return t;
    }
  } catch {
    // fall through
  }
  console.warn('beamroom-eq.bin not found next to this page; tracing the room here (slow).');
  bakedFrom = 'trace';
  const { traceEq } = await import('./beambake');
  return traceEq();
})();
const E_SUN = eq.E;
/** The irradiance on the walls under the current lamp (E_SUN scaled wavelength by wavelength). */
const E = Float64Array.from(E_SUN);
/** The current lamp's emission spectrum. */
const LAMP = Float64Array.from(SUN);
let lampName: LampName = 'sun';
let FLUENCE = eq.fluence.sun!;
export const lamp = () => lampName;
/** Light the room by another lamp: exact, since transport acts wavelength by wavelength. */
export function setLamp(name: LampName): void {
  lampName = name;
  const S = LAMP_SPECTRUM[name];
  LAMP.set(S);
  const bins = E.length / NS;
  for (let b = 0; b < bins; b++) for (let i = 0; i < NS; i++) E[b * NS + i] = (E_SUN[b * NS + i]! * S[i]!) / SUN[i]!;
  FLUENCE = eq.fluence[name]!;
}
/** Light leaving a diffuse bin (Lambertian, 2D: reflectance × irradiance / 2). */
export const outgoing = (s: Seg, out: Float64Array) => {
  const b = s.bin * NS;
  for (let i = 0; i < NS; i++) out[i] = (s.albedo![i]! * E[b + i]!) / 2;
};
/** The room's equilibrium fluence (XYZ per cell) under the current lamp. */
export const fluence = () => FLUENCE;
export { GRID_SIZE };

// --- Reading the light field back: L(x, ω) ---------------------------------------
// The lamp's emission, normalised to total power 1 per unit of SUN.
export const EMIT_NORM = 1 / (SOURCE.waist * Math.sqrt(2 * Math.PI) * SOURCE.sigma * Math.sqrt(2 * Math.PI));
/** The spectrum of the light at x travelling in direction w, into out. Returns the surface it came from. */
export function lightAlong(x: Vec, w: Vec, out: Float64Array, path: Vec[], depth = 0): void {
  out.fill(0);
  path.push(x);
  if (depth > 12) return;
  const back = v(-w.x, -w.y);
  // Through the lamp's opening, if the ray comes out of the housing.
  const h = hit(x, back, null);
  // The lamp's opening, a segment C + N s, |s| < 0.9: solve x + back t = C + N s.
  const opening = (() => {
    const cross = (p: Vec, q: Vec) => p.x * q.y - p.y * q.x;
    const den = cross(back, N);
    if (Math.abs(den) < 1e-12) return null;
    const r = sub(SOURCE.center, x);
    const t = cross(r, N) / den;
    const s = cross(r, back) / den;
    return t > EPS && Math.abs(s) < 0.9 ? { t, s } : null;
  })();
  if (opening && (!h || opening.t < h.t) && dot(w, A) > 0) {
    path.push(add(x, back, opening.t));
    const ang = Math.atan2(dot(w, N), dot(w, A));
    const g = Math.exp(-(opening.s ** 2) / (2 * SOURCE.waist ** 2)) * Math.exp(-(ang ** 2) / (2 * SOURCE.sigma ** 2));
    for (let i = 0; i < NS; i++) out[i] = LAMP[i]! * g * EMIT_NORM;
    return;
  }
  if (!h) return;
  if (h.s.kind === 'black') {
    path.push(h.p);
    return;
  }
  if (h.s.kind === 'mirror') {
    const wIn = reflect(w, h.s.n);
    lightAlong(h.p, wIn, out, path, depth + 1);
    for (let i = 0; i < NS; i++) out[i]! *= MIRROR_R;
    return;
  }
  path.push(h.p);
  if (dot(w, h.s.n) <= 0) return; // its back: nothing leaves that way
  outgoing(h.s, out);
}

// --- Drawing ------------------------------------------------------------------------
// The reference brightness: a bright-but-ordinary wall (the 90th percentile of
// the diffuse surfaces), not the spot the beam lands on, which is far brighter.
export const L_REF = (() => {
  const tmp = new Float64Array(NS);
  const peaks: number[] = [];
  for (const s of segs) if (s.bin >= 0) {
    outgoing(s, tmp);
    peaks.push(Math.max(...tmp));
  }
  peaks.sort((a, b) => a - b);
  return peaks[Math.floor(peaks.length * 0.9)]!;
})();

/** Blur a fluence grid twice, 3 x 3, against Monte Carlo grain. */
function blurred(F: Float64Array): Float64Array {
  let f = F;
  for (let pass = 0; pass < 2; pass++) {
    const g = new Float64Array(f.length);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue;
        sum += f[(yy * GW + xx) * 3 + c]!;
        n++;
      }
      g[(y * GW + x) * 3 + c] = sum / n;
    }
    f = g;
  }
  return f;
}
/**
 * The exposure of a fluence grid: the 90th percentile of the lit cells (inside
 * the beam the light is far brighter, and saturates; the bounced light sits low
 * and dark).
 */
export function exposureOf(F: Float64Array): number {
  const f = blurred(F);
  const Ys: number[] = [];
  for (let i = 0; i < GW * GH; i++) if (f[i * 3 + 1]! > 0) Ys.push(f[i * 3 + 1]!);
  Ys.sort((a, b) => a - b);
  return Ys[Math.floor(Ys.length * 0.9)]! * 1.2;
}

/**
 * The walls, in the colour of the light leaving them; the outlines; the room
 * coloured by its light. Options: another fluence to colour the room by (E or
 * T(L) from fluenceOf), its exposure (to share one between panels), and
 * `walls: false` to draw the walls as a plain outline instead (for E, where no
 * light leaves them).
 */
export function drawRoom(room: THREE.Group, opts: { fluence?: Float64Array; exposure?: number; walls?: boolean; wallInk?: number } = {}): void {
  const { fluence = FLUENCE, walls = true } = opts;
  const wallInk = opts.wallInk ?? C.slate;
  // The walls, in the colour and brightness of the light leaving them.
  if (!walls) {
    const hx = ROOM_HALF.x - ROOM_R;
    const hy = ROOM_HALF.y - ROOM_R;
    const pts: [number, number, number][] = [];
    for (const [cx, cy, a0] of [[hx, hy, 0], [-hx, hy, 90], [-hx, -hy, 180], [hx, -hy, 270]] as const)
      for (let k = 0; k <= 6; k++) {
        const q = add(v(cx, cy), fromAngle(a0 + (90 * k) / 6), ROOM_R);
        pts.push([q.x, q.y, 0]);
      }
    pts.push(pts[0]!);
    room.add(polyline(pts, { color: C.slateDeep, width: 5 }));
  } else {
    const tmp = new Float64Array(NS);
    const Yref = toXYZ(spectrum(() => L_REF))[1];
    for (const s of segs) {
      if (s.kind !== 'diffuse') continue;
      outgoing(s, tmp);
      const [X, Y, Z] = toXYZ(tmp);
      const k = 1.0 / Yref;
      const inset = (p: Vec) => [add(p, s.n, 0.04).x, add(p, s.n, 0.04).y, 0] as [number, number, number];
      room.add(polyline([inset(s.a), inset(s.b)], { color: xyzToHex(X * k, Y * k, Z * k), width: 7 }));
    }
  }
  // Outlines: the room's edge, the mirrors, the housing.
  {
    const lineIn = (pts: Vec[], color: number, width: number) => room.add(polyline(pts.map((p) => [p.x, p.y, 0.01] as [number, number, number]), { color, width }));
    lineIn([add(FLAT.mid, FLAT.dir, -FLAT.half), add(FLAT.mid, FLAT.dir, FLAT.half)], wallInk, 5);
    lineIn(arcPts, wallInk, 5);
    lineIn(HOUSING, wallInk, 5);
  }
  // The room, coloured by the light in it: the fluence image, tone-mapped.
  room.add(fluenceMesh(fluence, opts.exposure));
}

/** A fluence grid as an image of the room (blurred, tone-mapped 1 - exp about `exposure`). */
export function fluenceMesh(fluence: Float64Array, exposure?: number): THREE.Mesh {
  const f = blurred(fluence);
  const Yref = exposure ?? exposureOf(fluence);
  const data = new Uint8Array(GW * GH * 4);
  const hx = ROOM_HALF.x - ROOM_R;
  const hy = ROOM_HALF.y - ROOM_R;
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const px = -ROOM_HALF.x + (x + 0.5) * CELL;
      const py = -ROOM_HALF.y + (y + 0.5) * CELL;
      const qx = Math.max(Math.abs(px) - hx, 0);
      const qy = Math.max(Math.abs(py) - hy, 0);
      const inRoom = Math.hypot(qx, qy) < ROOM_R;
      const Y = f[i * 3 + 1]! / Yref;
      const k = Y > 0 ? (1 - Math.exp(-Y)) / Y / Yref : 0;
      const hex = xyzToHex(f[i * 3]! * k, f[i * 3 + 1]! * k, f[i * 3 + 2]! * k);
      data[i * 4] = (hex >> 16) & 255;
      data[i * 4 + 1] = (hex >> 8) & 255;
      data[i * 4 + 2] = hex & 255;
      data[i * 4 + 3] = inRoom ? 255 : 0;
    }
  }
  const tex = new THREE.DataTexture(data, GW, GH, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const image = new THREE.Mesh(new THREE.PlaneGeometry(2 * ROOM_HALF.x, 2 * ROOM_HALF.y), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  image.position.z = -0.02;
  return image;
}
