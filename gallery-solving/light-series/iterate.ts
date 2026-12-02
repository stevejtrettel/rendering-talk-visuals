/**
 * Iterating from any start, in the discretized beam room (src/discrete-room.ts,
 * the room of demos/discrete-room: 114 pieces x 12 outgoing sectors x RGB, T a
 * real matrix). L_{k+1} = E + T L_k from darkness, from the lamp's light, or
 * from walls glowing in arbitrary colours: every start washes out and lands on
 * the same light. With the lamp off, L_{k+1} = T L_k, and the room goes dark
 * (the MAA clips iterate-from-black, fixed-point, light-dies-out, in this room).
 *
 * The bars are the distance to where it is going (the equilibrium, or darkness
 * with the lamp off), in power, so each is a fixed fraction of the one before,
 * at most the largest reflectance: the contraction.
 */

import * as THREE from 'three';
import { C } from '@/style';
import { polyline } from '@/lines';
import { label, setText } from '@/text';
import { ROOM_HALF } from '@/beamscene';
import { pieces, N, HALF, index, buildT, sourceE, type SparseT } from '@/discrete-room';
import type { Page } from '../_shell/plate';
import type { Mode } from '../_shell/modes';
import { autoStepper } from '../_shell/plate';
import { chips, stepper, toggle } from '../_shell/house';
import { fillOf, exposureOfFill, wallRefOf, roomImage, pieceLines, lumOf } from './discrete-draw';

type Start = 'black' | 'lamp' | 'any';
const K_MAX = 24;

// Wide screens: the room on the left, the distances on the right. Tall screens
// (phones): the room above, the distances below it, the bars taller.
const WIDE = { S: 0.6, RX: -1.75, RY: -0.1, BX0: 2.05, BX1: 5.15, BASE: -1.55, BH: 2.9 };
const TALL = { S: 0.42, RX: 0, RY: 2.5, BX0: -2.15, BX1: 2.2, BASE: -3.55, BH: 3.75 };
export const TALL_CONTENT = { x0: -2.4, x1: 2.4, y0: -4.0, y1: 4.35 };
const isTall = () => window.innerHeight > window.innerWidth * 1.1;

function applyT(T: SparseT, L: Float64Array[], E: Float64Array[] | null): Float64Array[] {
  return [0, 1, 2].map((c) => {
    const out = new Float64Array(N);
    const Lc = L[c]!;
    for (let r = 0; r < N; r++) {
      const s = T.rowScale[c]![r]!;
      if (!s) continue;
      const cs = T.cols[r]!;
      const vs = T.vals[r]!;
      let acc = 0;
      for (let e = 0; e < cs.length; e++) acc += vs[e]! * Lc[cs[e]!]!;
      out[r] = s * acc;
    }
    if (E) for (let r = 0; r < N; r++) out[r]! += E[c]![r]!;
    return out;
  });
}

/** Power of a light field: the light leaving each piece, over its sectors and length. */
const LEN = pieces.map((p) => Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y));
function power(L: Float64Array[]): number {
  let s = 0;
  for (let p = 0; p < pieces.length; p++)
    for (let k = 0; k < HALF; k++) {
      const i = index(p, k);
      s += LEN[p]! * Math.abs(lumOf(L[0]![i]!, L[1]![i]!, L[2]![i]!));
    }
  return s;
}
const diff = (A: Float64Array[], B: Float64Array[]) => A.map((a, c) => a.map((x, i) => x - B[c]![i]!));

export function buildIterate(_page: Page, bar: HTMLElement): Mode {
  const group = new THREE.Group();
  const T = buildT();
  const E = sourceE('beam');
  // The equilibrium, by running the series out (it converges: every row of T sums below 1).
  let Lstar = E.map((e) => Float64Array.from(e));
  for (let k = 0; k < 600; k++) Lstar = applyT(T, Lstar, E);
  const fillStar = fillOf(Lstar);
  const expose = exposureOfFill(fillStar);
  const wallRef = wallRefOf(Lstar);

  // An arbitrary start: every wall piece glowing evenly in a colour of its own.
  const anyStart = (() => {
    let sd = 0x9e3779b9;
    const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    const L = [0, 1, 2].map(() => new Float64Array(N));
    pieces.forEach((pc, p) => {
      if (pc.kind !== 'matte') return;
      const h = r() * 2 * Math.PI;
      const rgb = [0, 1, 2].map((c) => 0.15 + 0.85 * Math.max(0, Math.cos(h - (2 * Math.PI * c) / 3)));
      const m = (1.6 + 1.4 * r()) * wallRef;
      for (let k = 0; k < HALF; k++) for (let c = 0; c < 3; c++) L[c]![index(p, k)] = m * rgb[c]!;
    });
    return L;
  })();

  let Lay = isTall() ? TALL : WIDE;
  const room = new THREE.Group();
  group.add(room);
  const img = roomImage();
  room.add(img.mesh);
  const lines = pieceLines(6);
  room.add(lines.group);
  const title = label('', { size: 0.32, color: C.bone, anchorX: 'center', anchorY: 'bottom' });
  const rule = label('', { size: 0.24, color: C.ash, anchorX: 'center', anchorY: 'top' });
  group.add(title, rule);

  const axisOf = (l: typeof WIDE) => polyline([[l.BX0 - 0.05, l.BASE, 0], [l.BX1, l.BASE, 0]], { color: C.slate, width: 1.5 });
  const axes = new Map([[WIDE, axisOf(WIDE)], [TALL, axisOf(TALL)]]);
  for (const a of axes.values()) group.add(a);
  const barsTitle = label('', { size: 0.2, color: C.ash, anchorX: 'left', anchorY: 'top' });
  group.add(barsTitle);
  const bars = Array.from({ length: K_MAX + 1 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: C.ash }));
    m.visible = false;
    group.add(m);
    return m;
  });
  const ratio = label('', { size: 0.2, color: C.ash, anchorX: 'right', anchorY: 'bottom' });
  group.add(ratio);

  // Put every piece where the current layout wants it (the bar heights are paint's).
  const place = () => {
    const { S, RX, RY, BX0, BX1, BASE, BH } = Lay;
    room.scale.setScalar(S);
    room.position.set(RX, RY, 0);
    title.position.set(RX, RY + ROOM_HALF.y * S + 0.18, 0);
    rule.position.set(RX, RY - ROOM_HALF.y * S - 0.16, 0);
    for (const [l, a] of axes) a.visible = l === Lay;
    barsTitle.position.set(BX0 - 0.05, BASE - 0.1, 0);
    const bw = (BX1 - BX0) / (K_MAX + 1);
    bars.forEach((m, k) => {
      m.scale.x = bw * 0.72;
      m.position.x = BX0 + (k + 0.5) * bw;
    });
    ratio.position.set(BX1, BASE + BH + 0.05, 0);
  };
  place();

  let start: Start = 'any';
  let lamp = true;
  let k = 0;
  const q = new URLSearchParams(location.search);
  if (['black', 'lamp', 'any'].includes(q.get('start') ?? '')) start = q.get('start') as Start;
  if (q.has('dark')) lamp = false;
  if (q.has('k')) k = Math.max(0, Math.min(K_MAX, Number(q.get('k'))));
  const auto = autoStepper(0.75);
  if (q.has('k')) auto.hold();

  let seq: Float64Array[][] = [];
  let dist: number[] = [];
  const recompute = () => {
    const L0 = start === 'black' ? E.map((e) => new Float64Array(e.length)) : start === 'lamp' ? E.map((e) => Float64Array.from(e)) : anyStart.map((a) => Float64Array.from(a));
    seq = [L0];
    for (let i = 1; i <= K_MAX; i++) seq.push(applyT(T, seq[i - 1]!, lamp ? E : null));
    const target = lamp ? Lstar : null;
    dist = seq.map((L) => (target ? power(diff(L, target)) : power(L)));
  };
  const START_NAME: Record<Start, string> = { black: 'darkness', lamp: 'the lamp’s light', any: 'glowing walls' };
  const paint = () => {
    const L = seq[k]!;
    img.set(fillOf(L), expose);
    lines.set(L, wallRef, lamp);
    setText(title, k === 0 ? `start: ${START_NAME[start]}` : `after ${k} step${k === 1 ? '' : 's'}`);
    setText(rule, lamp ? 'each step replaces L by E + T(L)' : 'the lamp off: each step replaces L by T(L)');
    setText(barsTitle, lamp ? 'distance to the equilibrium' : 'light left in the room');
    const { BASE, BH } = Lay;
    const top = Math.max(...dist.slice(0, 3), 1e-12);
    bars.forEach((b, i) => {
      const h = Math.max(0.004, (BH * dist[i]!) / top);
      b.scale.y = h;
      b.position.y = BASE + h / 2;
      b.visible = i <= k && dist[i]! > 0;
      (b.material as THREE.MeshBasicMaterial).color.setHex(i === k ? C.bone : C.ash);
    });
    setText(ratio, k >= 1 && dist[k - 1]! > 1e-12 ? `each bar / the one before: ${(dist[k]! / dist[k - 1]!).toFixed(2)}` : '');
    steps.set(k);
  };

  const pick = chips(bar, [{ value: 'black', label: 'from black' }, { value: 'lamp', label: 'from E' }, { value: 'any', label: 'from anything' }] as const, start, (s) => {
    auto.hold();
    start = s;
    k = 0;
    recompute();
    paint();
  });
  const lampToggle = toggle(bar, 'lamp on', lamp, (on) => {
    auto.hold();
    lamp = on;
    recompute();
    paint();
  });
  const steps = stepper(bar, {
    label: 'step',
    min: 0,
    max: K_MAX,
    value: k,
    format: (n) => String(n),
    onChange: (n) => {
      auto.hold();
      k = n;
      paint();
    },
  });
  recompute();
  paint();
  let rest = 0;
  // Auto: run each start out, then the next start; then the same with the lamp off.
  const ORDER: [Start, boolean][] = [['any', true], ['black', true], ['lamp', true], ['any', false]];
  let oi = ORDER.findIndex(([s, l]) => s === start && l === lamp);
  window.addEventListener('resize', () => {
    const next = isTall() ? TALL : WIDE;
    if (next === Lay) return;
    Lay = next;
    place();
    paint();
  });
  return {
    group,
    controls: [pick.el, lampToggle.el, steps.el],
    content: { x0: -5.1, x1: 5.2, y0: -2.3, y1: 2.2 },
    caption: 'Replace L by E + T(L) again and again, from any start: it washes out and lands on the same light. Turn the lamp off and the room goes dark.',
    frame(dt) {
      if (!auto.tick(dt)) return;
      if (k < 14) {
        k++;
        paint();
        return;
      }
      if (++rest < 4) return;
      rest = 0;
      oi = (oi + 1) % ORDER.length;
      [start, lamp] = ORDER[oi]!;
      pick.set(start);
      lampToggle.set(lamp);
      k = 0;
      recompute();
      paint();
    },
  };
}
