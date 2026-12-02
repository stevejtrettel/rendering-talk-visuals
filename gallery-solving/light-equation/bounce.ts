/**
 * E and T(E) as rays (demos/beam-bounce, unchanged but for its frame): the
 * lamp's light, each ray from the opening to the first thing it meets; and the
 * room acting on it once, a mirror reflecting, a wall sending light every way
 * in its colour, the housing absorbing. Rays add where they cross.
 */

import * as THREE from 'three';
import { C } from '@/style';
import { polyline, segments } from '@/lines';
import { label } from '@/text';
import { xyzToHex } from '@/response';
import { type Vec, type Seg, v, add, dot, perp, unit, reflect, SUN, MIRROR_R, ROOM_HALF, SOURCE, A, N, segs, FLAT, arcPts, HOUSING, hit, toXYZ } from '@/beamscene';
import type { Page } from '../_shell/plate';
import type { Mode } from '../_shell/modes';

export function buildBounce(_page: Page, _bar: HTMLElement): Mode {
  const group = new THREE.Group();
  const SCALE = 0.46;
  // Wide screens: the two rooms in a row. Tall screens (phones): stacked, E above T(E).
  const WIDE = { at: { E: [-2.55, 0], T: [2.55, 0] } as Record<'E' | 'T', [number, number]>, content: { x0: -5.0, x1: 5.0, y0: -1.92, y1: 1.4 } };
  const TALL = { at: { E: [0, 1.9], T: [0, -1.9] } as Record<'E' | 'T', [number, number]>, content: { x0: -2.5, x1: 2.5, y0: -3.77, y1: 3.3 } };
  const tall = () => window.innerHeight > window.innerWidth * 1.1;
  let LAY = tall() ? TALL : WIDE;
  const placed: { key: 'E' | 'T'; room: THREE.Group; name: THREE.Object3D }[] = [];
  const RAYS = 160;
  const FAN = 9;
  /** Brightness of one ray of E, as drawn. */
  const GAIN = 0.28;

  // --- The rays ---------------------------------------------------------------------
  const Y_SUN = toXYZ(SUN)[1];
  type Ray = { a: Vec; b: Vec; w: Float64Array };
  const E: Ray[] = [];
  const TE: Ray[] = [];
  // The inverse normal CDF, for stratifying the beam's Gaussians.
  const probit = (p: number) => {
    // Acklam's rational approximation, central region is enough here (p in [0.02, 0.98]).
    const q = p - 0.5;
    const r = q * q;
    return (q * (((((-39.6968302866538 * r + 220.946098424521) * r - 275.928510446969) * r + 138.357751867269) * r - 30.6647980661472) * r + 2.50662827745924)) /
      (((((-54.4760987982241 * r + 161.585836858041) * r - 155.698979859887) * r + 66.8013118877197) * r - 13.2806815528857) * r + 1);
  };
  const ACROSS = 16; // RAYS = ACROSS × ALONG, stratified
  const ALONG = RAYS / ACROSS;
  for (let i = 0; i < ACROSS; i++) {
    for (let j = 0; j < ALONG; j++) {
      const s = Math.max(-0.85, Math.min(0.85, SOURCE.waist * probit(0.03 + (0.94 * (i + 0.5)) / ACROSS)));
      const ang = SOURCE.sigma * probit(0.03 + (0.94 * (j + 0.5)) / ALONG);
      const o = add(SOURCE.center, N, s);
      const d = unit(add(A, N, Math.tan(ang)));
      const w = SUN.map((x) => x / RAYS);
      const h = hit(o, d, null);
      if (!h) continue;
      E.push({ a: o, b: h.p, w });
      // T: respond at the surface, then travel to the next.
      if (h.s.kind === 'black') continue;
      const goOn = (from: Seg, p: Vec, d2: Vec, w2: Float64Array) => {
        const h2 = hit(p, d2, from);
        if (h2) TE.push({ a: p, b: h2.p, w: w2 });
      };
      if (h.s.kind === 'mirror') {
        goOn(h.s, h.p, reflect(d, h.s.n), w.map((x) => x * MIRROR_R));
      } else if (dot(d, h.s.n) < 0) {
        for (let k = 0; k < FAN; k++) {
          const st = -1 + (2 * (k + 0.5)) / FAN; // sin θ, uniform: cosine-distributed in 2D
          const d2 = unit(add(add(v(0, 0), h.s.n, Math.sqrt(1 - st * st)), perp(h.s.n), st));
          goOn(h.s, h.p, d2, w.map((x, i) => (x * h.s.albedo![i]!) / FAN));
        }
      }
    }
  }

  function drawPanel(key: 'E' | 'T', rays: Ray[], name: string): void {
    const room = new THREE.Group();
    room.scale.setScalar(SCALE);
    group.add(room);
    // The room: its walls dim in their material colour, the mirrors and housing in slate.
    const P = (p: Vec, z = 0) => [p.x, p.y, z] as [number, number, number];
    for (const s of segs) {
      if (s.kind !== 'diffuse') continue;
      const [X, Y, Z] = toXYZ(s.albedo!);
      room.add(polyline([P(s.a), P(s.b)], { color: xyzToHex(X * 0.45, Y * 0.45, Z * 0.45), width: 4 }));
    }
    room.add(polyline([P(add(FLAT.mid, FLAT.dir, -FLAT.half)), P(add(FLAT.mid, FLAT.dir, FLAT.half))], { color: C.slate, width: 4 }));
    room.add(polyline(arcPts.map((p) => P(p)), { color: C.slate, width: 4 }));
    room.add(polyline(HOUSING.map((p) => P(p)), { color: C.slate, width: 4 }));
    // The rays, additive.
    const pos: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    for (const r of rays) {
      const [X, Y, Z] = toXYZ(r.w);
      const k = (GAIN * RAYS) / Y_SUN;
      c.setHex(xyzToHex(X * k, Y * k, Z * k));
      pos.push(r.a.x, r.a.y, 0.01, r.b.x, r.b.y, 0.01);
      for (let e = 0; e < 2; e++) col.push(c.r, c.g, c.b);
    }
    room.add(segments(pos, col, { width: 1.6, additive: true }));
    const l = label(name, { size: 0.3, color: C.bone, anchorX: 'center', anchorY: 'top' });
    group.add(l);
    placed.push({ key, room, name: l });
  }
  drawPanel('E', E, 'E');
  drawPanel('T', TE, 'T(E)');
  // Put every piece where the current layout wants it.
  const place = () => {
    for (const { key, room, name } of placed) {
      const [x, y] = LAY.at[key];
      room.position.set(x, y, 0);
      name.position.set(x, y - ROOM_HALF.y * SCALE - 0.25, 0);
    }
  };
  place();
  let active = false;
  const mode: Mode = {
    group,
    content: LAY.content,
    caption: 'The lamp\u2019s light E, drawn as rays, and T(E): the room acting on it once.',
    enter() { active = true; },
    leave() { active = false; },
  };
  window.addEventListener('resize', () => {
    const next = tall() ? TALL : WIDE;
    if (next === LAY) return;
    LAY = next;
    place();
    mode.content = LAY.content;
    if (active) _page.setContent(LAY.content);
  });
  return mode;
}
