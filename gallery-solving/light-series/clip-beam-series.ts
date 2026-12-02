/**
 * The equilibrium as a series, in the beam room.
 *
 * (Id - T)^-1 E = E + TE + T²E + …, drawn (Steve, 2026-10-29: glow, not rays).
 * Left, one term: T^n E, the lamp's light after exactly n interactions (a
 * mirror or a wall) on its way through the room. Right, the running sum
 * E + TE + … + T^n E. Each is drawn as the room's other pictures of light are
 * (wave-room's brightness, light-field-room, equilibrium-room): the light at
 * each point, all directions together, in its colour, at one exposure, the
 * equilibrium's, shared by every panel, so the terms really do fade.
 *
 * The terms come from the same light tracing as the equilibrium
 * (src/beamroom.ts): every stretch of a photon's flight is filed under how
 * many times it has interacted since the lamp. So the sum of all the terms is
 * the computed equilibrium by construction; what the picture shows is how fast
 * it gets there. The bars and the readout measure power, the norm of the
 * slides (||T|| < 1 in total power): each term's power is the light's as it
 * sets out after n interactions, so every bar is smaller than the one before
 * (a pixel-by-pixel total of the glow would not be: it weighs light by how far
 * it flies). After BOUNCES terms the right panel takes the whole series, the
 * equilibrium itself, and the left the rest of it, every term from T^8 E on.
 *
 * Steps, not a fade: iterating is not time passing.
 *
 * `&clean` (Steve, 2026-11-04: "just the T^k E and the sum for our 2D room
 * side by side without clutter"): no power bars, no readout under the sum;
 * the two rooms larger and centred.
 *
 * `&clean&terms` (Steve, 2026-11-04: "one where we look at the powers"): only
 * the terms, one room, large. `&clean&small` ("then the next we show the
 * powers (smaller) next to the accumulating scene"): the terms in a small
 * room on the left, the running sum in a large one on the right.
 */

import * as THREE from 'three';
import { C } from '@/style';
import { polyline } from '@/lines';
import { label, setText } from '@/text';
import { ROOM_HALF, BOUNCES, drawRoom, fluenceOf, fluenceOfBounce, powerOfBounce, exposureOf, fluenceMesh } from '@/beamroom';
import type { ClipEnv } from '../_shell/clip';
import type { Box } from '../_shell/plate';

/** Tall screens (phones): the two panels stacked, terms above the sum. Set by build(). */
export const isTall = () => window.innerHeight > window.innerWidth * 1.1;
export const tallContent: Box = { x0: -2.45, x1: 2.45, y0: -4.35, y1: 4.4 };

// Wrapped for the gallery page (../demos/beam-series/main.ts, otherwise as written).
export function build(env: ClipEnv): void {
  const { createStage, createUI } = env;
  const ORTHO_H = 3;
  const stage = createStage({ camera: 'ortho', position: [0, 0, 10], target: [0, 0, 0], orthoHeight: ORTHO_H, lights: false, controls: false });
  const ui = createUI(stage);

  const q = new URLSearchParams(location.search);
  const CLEAN = q.has('clean');
  const TERMS = CLEAN && q.has('terms'); // only the terms, one large room
  const SMALL = CLEAN && q.has('small'); // the terms small, the sum large
  const exposure = exposureOf(fluenceOf('L'));
  // Each panel's centre and scale: [the terms, the running sum].
  const X = TERMS ? [0, 0] : SMALL ? [-3.4, 1.79] : CLEAN ? [-2.67, 2.67] : [-2.6, 2.6];
  const S = TERMS ? [0.78, 0.78] : SMALL ? [0.3, 0.6] : CLEAN ? [0.47, 0.47] : [0.44, 0.44];
  const Y0 = TERMS ? -0.3 : SMALL ? -0.25 : CLEAN ? -0.2 : -0.12; // low enough to leave the deck's title a band at the top
  const PANELS = TERMS ? [0] : [0, 1];
  // Each panel's pieces live in a group of their own, laid out at the wide
  // positions; on a tall screen the groups are moved into a column.
  const panel = [new THREE.Group(), new THREE.Group()];
  stage.add(panel[0]!, panel[1]!);

  // The empty rooms (outlines, mirrors, housing), once per panel.
  const blank = new Float64Array(fluenceOf('L').length);
  for (const i of PANELS) {
    const room = new THREE.Group();
    room.scale.setScalar(S[i]!);
    room.position.set(X[i]!, Y0, 0);
    drawRoom(room, { fluence: blank, exposure, walls: false });
    panel[i]!.add(room);
  }

  const holder = (F: Float64Array, i: number) => {
    const g = new THREE.Group();
    g.visible = false;
    if (!PANELS.includes(i)) return g; // a panel this layout leaves out
    const m = fluenceMesh(F, exposure);
    m.position.z = -0.01;
    g.scale.setScalar(S[i]!);
    g.position.set(X[i]!, Y0, 0);
    g.add(m);
    panel[i]!.add(g);
    return g;
  };

  // The terms, and the running sums; the last running sum is the whole series.
  const L = fluenceOf('L');
  let LY = 0;
  for (let n = 0; n <= BOUNCES; n++) LY += powerOfBounce(n);
  const terms: THREE.Group[] = [];
  const sums: THREE.Group[] = [];
  const termY: number[] = [];
  const sumY: number[] = [];
  const acc = new Float64Array(L.length);
  for (let n = 0; n < BOUNCES; n++) {
    const F = fluenceOfBounce(n);
    for (let i = 0; i < F.length; i++) acc[i]! += F[i]!;
    terms.push(holder(F, 0));
    sums.push(holder(Float64Array.from(acc), 1));
    termY.push(powerOfBounce(n));
    sumY.push((sumY[n - 1] ?? 0) + powerOfBounce(n));
  }
  const whole = holder(L, 1);
  const rest = holder(fluenceOfBounce(BOUNCES), 0);

  // Names over the panels, the share under the sum, the bars below.
  /**
   * A one-line formula with exponents, centred at its position. The label font
   * has superscript digits only up to ³, so `T^5E` sets the 5 as its own
   * smaller, raised label, laid out once troika has measured each piece.
   */
  class Formula {
    readonly group = new THREE.Group();
    private pieces: ReturnType<typeof label>[] = [];
    private text = '';
    private sups: boolean[] = [];
    constructor(private size: number, public color: number) {}
    set(text: string): void {
      if (text === this.text) return;
      this.text = text;
      for (const p of this.pieces) {
        this.group.remove(p);
        p.dispose();
      }
      const runs = text.split(/\^(\d+)/).map((t, i) => ({ t, sup: i % 2 === 1 })).filter((r) => r.t);
      const pieces = runs.map((r) =>
        label(r.t, { size: r.sup ? this.size * 0.62 : this.size, color: this.color, anchorX: 'left', anchorY: 'bottom-baseline' }),
      );
      this.pieces = pieces;
      this.sups = runs.map((r) => r.sup);
      for (const p of pieces) {
        p.visible = false;
        this.group.add(p);
      }
      this.laidOut = false;
    }
    private laidOut = true;
    /** Called every frame: once troika has measured every piece, set them in a row. */
    layout(): void {
      if (this.laidOut) return;
      const info = this.pieces.map((q) => (q as unknown as { textRenderInfo?: { blockBounds: number[] } }).textRenderInfo);
      if (info.some((x) => !x)) return;
      this.laidOut = true;
      const widths = info.map((x) => x!.blockBounds[2]! - x!.blockBounds[0]!);
      const gap = this.size * 0.03;
      const total = widths.reduce((a, w) => a + w + gap, -gap);
      let x = -total / 2;
      this.pieces.forEach((q, i) => {
        q.position.set(x, this.sups[i] ? this.size * 0.42 : 0, 0);
        q.visible = true;
        x += widths[i]! + gap;
      });
    }
  }
  const termName = (n: number) => (n === 0 ? 'E' : n === 1 ? 'TE' : `T^${n}E`);
  const sumName = (n: number) =>
    n === 0 ? 'E' : n === 1 ? 'E + TE' : n === 2 ? 'E + TE + T^2E' : `E + TE + ⋯ + ${termName(n)}`;
  const top = (i: number) => Y0 + ROOM_HALF.y * S[i]! + 0.25;
  const leftName = new Formula(SMALL ? 0.32 : 0.4, C.bone);
  const rightName = new Formula(0.4, C.bone);
  leftName.group.position.set(X[0]!, top(0), 0);
  rightName.group.position.set(X[1]!, top(1), 0);
  panel[0]!.add(leftName.group);
  if (!TERMS) panel[1]!.add(rightName.group);
  const share = label('', { size: 0.26, color: C.ash, anchorX: 'center', anchorY: 'top', position: [X[1]!, Y0 - ROOM_HALF.y * S[1]! - 0.15, 0] });
  panel[1]!.add(share);
  share.visible = !CLEAN;

  const BAR_W = 0.32;
  const BAR_H = 0.75;
  const BASE = -2.62;
  const barX = (n: number) => X[0]! + 0.4 - ((BOUNCES - 1) * 0.45) / 2 + n * 0.45;
  if (!CLEAN) {
    panel[0]!.add(polyline([[barX(0) - 0.35, BASE, 0], [barX(BOUNCES - 1) + 0.35, BASE, 0]], { color: C.slate, width: 1.5 }));
    panel[0]!.add(label('the power of each term', { size: 0.2, color: C.ash, anchorX: 'left', anchorY: 'top', position: [barX(0) - 0.35, BASE - 0.08, 0] }));
  }
  const bars = termY.map((y, n) => {
    const h = (BAR_H * y) / termY[0]!;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W, h), new THREE.MeshBasicMaterial({ color: C.ash }));
    m.position.set(barX(n), BASE + h / 2, 0);
    m.visible = false;
    panel[0]!.add(m);
    return m;
  });

  // The column: each panel's extent (its name above, the bars or the share
  // below), stacked top to bottom and centred on x = 0.
  const nameTop = (i: number) => top(i) + 0.38;
  const bottom0 = CLEAN ? Y0 - ROOM_HALF.y * S[0]! - 0.1 : BASE - 0.35;
  const bottom1 = Y0 - ROOM_HALF.y * S[1]! - (CLEAN ? 0.1 : 0.5);
  const GAP = 0.35;
  const h0 = nameTop(0) - bottom0;
  const h1 = TERMS ? 0 : nameTop(1) - bottom1;
  const total = h0 + (TERMS ? 0 : GAP + h1);
  const halfW = Math.max(...PANELS.map((i) => ROOM_HALF.x * S[i]!)) + 0.14;
  Object.assign(tallContent, { x0: -halfW, x1: halfW, y0: -total / 2, y1: total / 2 });
  const place = () => {
    if (!isTall()) {
      panel.forEach((p) => p.position.set(0, 0, 0));
      return;
    }
    panel[0]!.position.set(-X[0]!, total / 2 - nameTop(0), 0);
    panel[1]!.position.set(-X[1]!, total / 2 - h0 - GAP - nameTop(1), 0);
  };
  place();
  window.addEventListener('resize', place);

  // --- Stepping ----------------------------------------------------------------
  const LEAD = 1.0;
  const PER = 1.8;
  const HOLD = 3.5;
  const STEPS = BOUNCES + 1; // the terms, then the whole series
  stage.duration = LEAD + STEPS * PER + HOLD;
  const params = { step: -1 };
  ui.params.add(params, 'step', -1, STEPS - 1, 1).name('step (-1: cycle)');

  let shown = -2;
  stage.frame((t) => {
    leftName.layout();
    rightName.layout();
    const u = t % stage.duration;
    const k = params.step >= 0 ? params.step : Math.min(STEPS - 1, Math.max(0, Math.floor((u - LEAD) / PER)));
    if (k === shown) return;
    shown = k;
    const last = k === STEPS - 1;
    const n = Math.min(k, BOUNCES - 1);
    terms.forEach((g, i) => (g.visible = !last && i === n));
    sums.forEach((g, i) => (g.visible = !last && i === n));
    whole.visible = last;
    rest.visible = last;
    bars.forEach((b, i) => (b.visible = !CLEAN && i <= n));
    leftName.set(last ? `${termName(BOUNCES)} + ⋯` : termName(n));
    // Amber is the deck's colour for the equilibrium: only the whole series gets it.
    rightName.color = last ? C.ochre : C.bone;
    rightName.set(last ? 'E + TE + T^2E + ⋯' : sumName(n));
    setText(share, last ? 'the equilibrium' : `${((100 * sumY[n]!) / LY).toFixed(1)}% of the equilibrium`);
  });

  stage.start();

}
