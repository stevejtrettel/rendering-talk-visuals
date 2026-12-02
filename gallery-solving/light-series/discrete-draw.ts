/**
 * Drawing a light field of the discretized beam room (src/discrete-room.ts):
 * the room's fill (the light arriving at each place, averaged over all
 * directions, gathered piece by piece) and the pieces in the light leaving
 * them. The same pictures as demos/discrete-room ?show=solve, but with each
 * cell's view of the pieces worked out once, so a new light field draws in a
 * few milliseconds and the iteration can be stepped live.
 */

import * as THREE from 'three';
import { C } from '@/style';
import { polyline } from '@/lines';
import { type Vec, v, add, sub, ROOM_HALF, ROOM_R, HOUSING } from '@/beamscene';
import { pieces, HALF, index, castPiece, sectorOf, isSource, type RGB } from '@/discrete-room';

export const GW = 132;
export const GH = Math.round((GW * ROOM_HALF.y) / ROOM_HALF.x);
const inside = (p: Vec) => {
  const dx = Math.max(Math.abs(p.x) - (ROOM_HALF.x - ROOM_R), 0);
  const dy = Math.max(Math.abs(p.y) - (ROOM_HALF.y - ROOM_R), 0);
  return Math.hypot(dx, dy) < ROOM_R;
};
export const lumOf = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const hexOf = (rgb: RGB) => new THREE.Color().setRGB(...(rgb.map((x) => Math.min(1, Math.max(0, x))) as RGB), THREE.LinearSRGBColorSpace).getHex();

/** For each cell inside the room: the (entry, weight) pairs its fill sums, flattened. */
let view: { start: Int32Array; entry: Int32Array; weight: Float32Array } | null = null;
function cellView() {
  if (view) return view;
  const start = new Int32Array(GW * GH + 1).fill(0);
  const entry: number[] = [];
  const weight: number[] = [];
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const c = j * GW + i;
      start[c] = entry.length;
      const x = v(-ROOM_HALF.x + ((i + 0.5) / GW) * 2 * ROOM_HALF.x, -ROOM_HALF.y + ((j + 0.5) / GH) * 2 * ROOM_HALF.y);
      if (!inside(x)) continue;
      pieces.forEach((pc, p) => {
        const mid = add(pc.a, sub(pc.b, pc.a), 0.5);
        const toMid = sub(mid, x);
        const out = v(-toMid.x, -toMid.y);
        if (out.x * pc.n.x + out.y * pc.n.y <= 0) return;
        const dist = Math.hypot(toMid.x, toMid.y);
        if (castPiece(x, v(toMid.x / dist, toMid.y / dist)) !== p) return;
        const k = sectorOf(p, v(out.x / dist, out.y / dist));
        if (k < 0) return;
        const aa = Math.atan2(pc.a.y - x.y, pc.a.x - x.x);
        let da = Math.atan2(pc.b.y - x.y, pc.b.x - x.x) - aa;
        da = Math.abs(((da + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        entry.push(index(p, k));
        weight.push(da / (2 * Math.PI));
      });
    }
  start[GW * GH] = entry.length;
  // Cells outside the room have start[c] === start[c + 1]; mark them by a flag array instead.
  view = { start, entry: Int32Array.from(entry), weight: Float32Array.from(weight) };
  return view;
}
const insideMask = (() => {
  const m = new Uint8Array(GW * GH);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) m[j * GW + i] = inside(v(-ROOM_HALF.x + ((i + 0.5) / GW) * 2 * ROOM_HALF.x, -ROOM_HALF.y + ((j + 0.5) / GH) * 2 * ROOM_HALF.y)) ? 1 : 0;
  return m;
})();

/** The fill: RGB per cell, the light arriving there averaged over all directions. */
export function fillOf(L: ArrayLike<number>[]): Float32Array {
  const { start, entry, weight } = cellView();
  const F = new Float32Array(GW * GH * 3);
  for (let c = 0; c < GW * GH; c++) {
    let r = 0, g = 0, b = 0;
    for (let e = start[c]!; e < start[c + 1]!; e++) {
      const w = weight[e]!;
      const n = entry[e]!;
      r += L[0]![n]! * w;
      g += L[1]![n]! * w;
      b += L[2]![n]! * w;
    }
    F[c * 3] = r;
    F[c * 3 + 1] = g;
    F[c * 3 + 2] = b;
  }
  return F;
}

/** The exposure the clip uses: the 90th percentile of the lit cells' brightness, times 1.2. */
export function exposureOfFill(F: Float32Array): number {
  const lum: number[] = [];
  for (let k = 0; k < GW * GH; k++) {
    if (!insideMask[k]) continue;
    const Y = lumOf(F[k * 3]!, F[k * 3 + 1]!, F[k * 3 + 2]!);
    if (Y > 0) lum.push(Y);
  }
  lum.sort((a, b) => a - b);
  return lum[Math.floor(lum.length * 0.9)]! * 1.2 || 1;
}
/** A bright-but-ordinary wall's light (the 90th percentile), for colouring the pieces. */
export function wallRefOf(L: ArrayLike<number>[]): number {
  const ys = pieces
    .map((pc, i) => {
      if (pc.kind !== 'matte') return 0;
      let y = 0;
      for (let k = 0; k < HALF; k++) y += lumOf(L[0]![index(i, k)]!, L[1]![index(i, k)]!, L[2]![index(i, k)]!) / HALF;
      return y;
    })
    .filter((y) => y > 0)
    .sort((a, b) => a - b);
  return ys[Math.floor(ys.length * 0.9)]! || 1;
}

/** A room image whose texture can be refilled. */
export function roomImage(): { mesh: THREE.Mesh; set(F: Float32Array, expose: number): void } {
  const data = new Uint8Array(GW * GH * 4);
  const tex = new THREE.DataTexture(data, GW, GH, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * ROOM_HALF.x, 2 * ROOM_HALF.y), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  mesh.position.z = -0.1;
  const enc = (lin: number) => Math.round(255 * (lin <= 0.0031308 ? 12.92 * lin : 1.055 * lin ** (1 / 2.4) - 0.055));
  return {
    mesh,
    set(F, expose) {
      for (let k = 0; k < GW * GH; k++) {
        const o = k * 4;
        if (!insideMask[k]) {
          data[o + 3] = 0;
          continue;
        }
        const r = F[k * 3]!, g = F[k * 3 + 1]!, b = F[k * 3 + 2]!;
        const Y = lumOf(r, g, b) / expose;
        const s = Y > 0 ? (1 - Math.exp(-Y)) / Y / expose : 0;
        data[o] = enc(Math.min(1, r * s));
        data[o + 1] = enc(Math.min(1, g * s));
        data[o + 2] = enc(Math.min(1, b * s));
        data[o + 3] = 255;
      }
      tex.needsUpdate = true;
    },
  };
}

/** The pieces, each a short line with gaps at its ends so the cuts show; recolourable. */
export function pieceLines(width = 6): { group: THREE.Group; set(L: ArrayLike<number>[] | null, wallRef: number, lamp?: boolean): void } {
  const group = new THREE.Group();
  const lines: { i: number; line: ReturnType<typeof polyline> }[] = [];
  pieces.forEach((p, i) => {
    if (p.kind === 'mirror' && i % 2 === 1) return;
    const g = 0.035;
    const len = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
    const a = add(p.a, sub(p.b, p.a), g / len);
    const b = add(p.b, sub(p.a, p.b), g / len);
    const line = polyline([[a.x, a.y, 0.01], [b.x, b.y, 0.01]], { color: C.slateDeep, width });
    group.add(line);
    lines.push({ i, line });
  });
  group.add(polyline(HOUSING.map((p) => [p.x, p.y, 0.01] as [number, number, number]), { color: C.slate, width: 4 }));
  return {
    group,
    set(L, wallRef, lamp = true) {
      for (const { i, line } of lines) {
        const p = pieces[i]!;
        let hex: number;
        if (isSource(i)) hex = lamp ? 0xffffff : C.slateDeep;
        else if (p.kind === 'mirror') hex = C.bone;
        else if (!L) hex = C.slateDeep;
        else {
          const s = [0, 1, 2].map((c) => {
            let t = 0;
            for (let k = 0; k < HALF; k++) t += L[c]![index(i, k)]!;
            return Math.min(1, t / HALF / wallRef);
          }) as RGB;
          hex = Math.max(...s) < 0.02 ? C.slateDeep : hexOf(s);
        }
        (line.material as unknown as { color: THREE.Color }).color.setHex(hex);
      }
    },
  };
}
