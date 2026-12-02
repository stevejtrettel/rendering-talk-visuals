/**
 * Guesses at the equilibrium (demos/equilibrium-room, default and ?panels=three):
 * a guess L, then T(L), the room acting on it once, then E + T(L), the lamp's
 * light added. Darkness, the lamp alone and glowing walls do not come back to
 * themselves; the equilibrium does (its T(L) traced on its own, so the match
 * holds to Monte Carlo noise). All panels share the equilibrium's exposure.
 */

import * as THREE from 'three';
import { C } from '@/style';
import { polyline } from '@/lines';
import { label, setText } from '@/text';
import { NS, ROOM_HALF, L_REF, drawRoom, fluenceOf, exposureOf, fluenceMesh, traceCandidate, type Candidate } from '@/beamroom';
import type { Page } from '../_shell/plate';
import type { Mode } from '../_shell/modes';
import { autoStepper, } from '../_shell/plate';
import { chips, stepper } from '../_shell/house';

type Key = 'dark' | 'lamp' | 'glow' | 'eq';

export function buildGuesses(_page: Page, bar: HTMLElement): Mode {
  const group = new THREE.Group();
  const exposure = exposureOf(fluenceOf('L'));
  const glow = Float64Array.from({ length: NS }, () => 0.8 * L_REF);
  const GUESSES: { key: Key; name: string; c?: Candidate }[] = [
    { key: 'dark', name: 'darkness', c: { lamp: false } },
    { key: 'lamp', name: 'the lamp alone', c: { lamp: true } },
    { key: 'glow', name: 'glowing walls', c: { lamp: false, wall: () => glow } },
    { key: 'eq', name: 'the equilibrium' },
  ];
  const E = fluenceOf('E');
  const S = 0.295;
  // Wide screens: the three panels in a row. Tall screens (phones): stacked, top to bottom.
  const RX = ROOM_HALF.x * S, RY = ROOM_HALF.y * S;
  const WIDE = { at: [[-3.62, -0.1], [0, -0.1], [3.62, -0.1]] as [number, number][], content: { x0: -5.3, x1: 5.3, y0: -1.5, y1: 1.35 } };
  const TALL = { at: [[0, 2.95], [0, 0], [0, -2.95]] as [number, number][], content: { x0: -1.75, x1: 1.75, y0: -4.25, y1: 4.25 } };
  const tall = () => window.innerHeight > window.innerWidth * 1.1;
  let L = tall() ? TALL : WIDE;
  const X = L.at.map((a) => a[0]);
  const blank = new Float64Array(E.length);
  const rooms = X.map(() => {
    const room = new THREE.Group();
    room.scale.setScalar(S);
    drawRoom(room, { fluence: blank, exposure, walls: false });
    group.add(room);
    return room;
  });
  const images = GUESSES.map(({ c }) => {
    let L: Float64Array, T: Float64Array;
    if (c) ({ L, T } = traceCandidate(c));
    else {
      L = fluenceOf('L');
      T = fluenceOf('T');
    }
    const ET = T.map((t, i) => t + E[i]!);
    return [L, T, ET].map((F, k) => {
      const m = fluenceMesh(F, exposure);
      m.position.z = -0.01;
      const holder = new THREE.Group();
      holder.scale.setScalar(S);
      holder.add(m);
      holder.visible = false;
      group.add(holder);
      return holder;
    });
  });
  const under = ['L', 'T(L)', 'E + T(L)'].map((n, k) => {
    const l = label(n, { size: 0.3, color: C.bone, anchorX: 'center', anchorY: 'top' });
    group.add(l);
    return l;
  });
  const arrowSet = (at: [number, number][], down: boolean) => ([[0, 'T'], [1, '+ E']] as const).map(([k, name]) => {
    const g = new THREE.Group();
    if (!down) {
      const y = at[k]![1];
      const x0 = at[k]![0] + RX + 0.12;
      const x1 = at[k + 1]![0] - RX - 0.12;
      g.add(polyline([[x0, y, 0], [x1, y, 0]], { color: C.bone, width: 3 }));
      g.add(polyline([[x1 - 0.1, y + 0.08, 0], [x1, y, 0], [x1 - 0.1, y - 0.08, 0]], { color: C.bone, width: 3 }));
      g.add(label(name, { size: 0.24, color: C.bone, anchorX: 'center', anchorY: 'bottom', position: [(x0 + x1) / 2, y + 0.08, 0] }));
    } else {
      const x = at[k]![0];
      const y0 = at[k]![1] - RY - 0.62;
      const y1 = at[k + 1]![1] + RY + 0.1;
      g.add(polyline([[x, y0, 0], [x, y1, 0]], { color: C.bone, width: 3 }));
      g.add(polyline([[x - 0.08, y1 + 0.1, 0], [x, y1, 0], [x + 0.08, y1 + 0.1, 0]], { color: C.bone, width: 3 }));
      g.add(label(name, { size: 0.24, color: C.bone, anchorX: 'left', anchorY: 'middle', position: [x + 0.14, (y0 + y1) / 2, 0] }));
    }
    group.add(g);
    return g;
  });
  const arrowsWide = arrowSet(WIDE.at, false);
  const arrowsTall = arrowSet(TALL.at, true);
  let arrows = L === TALL ? arrowsTall : arrowsWide;
  const guessName = label('', { size: 0.3, color: C.ash, anchorX: 'center', anchorY: 'bottom' });
  group.add(guessName);
  // For the equilibrium, the last panel is the first again: say so.
  const same = label('= L', { size: 0.3, color: C.ochre, anchorX: 'center', anchorY: 'bottom' });
  group.add(same);

  // Put every piece where the current layout wants it.
  const place = () => {
    const at = L.at;
    rooms.forEach((r, k) => r.position.set(at[k]![0], at[k]![1], 0));
    images.forEach((set) => set.forEach((h, k) => h.position.set(at[k]![0], at[k]![1], 0)));
    under.forEach((l, k) => l.position.set(at[k]![0], at[k]![1] - RY - 0.22, 0));
    guessName.position.set(at[0]![0], at[0]![1] + RY + 0.2, 0);
    if (L === TALL) { same.anchorX = 'left'; same.anchorY = 'top'; same.position.set(at[2]![0] + 0.72, at[2]![1] - RY - 0.22, 0); }
    else { same.anchorX = 'center'; same.anchorY = 'bottom'; same.position.set(at[2]![0], at[2]![1] + RY + 0.2, 0); }
    (same as unknown as { sync?: () => void }).sync?.();
    arrows = L === TALL ? arrowsTall : arrowsWide;
    for (const a of [...arrowsWide, ...arrowsTall]) a.visible = false;
  };
  place();

  let gi = 0;
  let step = 2;
  const q = new URLSearchParams(location.search);
  const g0 = GUESSES.findIndex((g) => g.key === q.get('guess'));
  if (g0 >= 0) gi = g0;
  if (q.has('step')) step = Math.max(0, Math.min(2, Number(q.get('step'))));
  else step = 0;
  const auto = autoStepper(1.5);
  if (q.has('guess') || q.has('step')) auto.hold();

  const paint = () => {
    images.forEach((set, i) => set.forEach((h, k) => (h.visible = i === gi && k <= step)));
    under.forEach((l, k) => (l.visible = k <= step));
    for (const a of L === TALL ? arrowsWide : arrowsTall) a.visible = false;
    arrows.forEach((a, k) => (a.visible = k < step));
    const g = GUESSES[gi]!;
    setText(guessName, g.name);
    (guessName as unknown as { color: number }).color = g.key === 'eq' ? C.ochre : C.ash;
    same.visible = g.key === 'eq' && step === 2;
    pick.set(g.key);
    steps.set(step);
  };
  const pick = chips(bar, GUESSES.map((g) => ({ value: g.key, label: g.name === 'the lamp alone' ? 'the lamp' : g.name === 'the equilibrium' ? 'equilibrium' : g.name })), GUESSES[gi]!.key, (k) => {
    auto.hold();
    gi = GUESSES.findIndex((g) => g.key === k);
    paint();
  });
  const NAMES = ['L', 'T(L)', 'E + T(L)'];
  const steps = stepper(bar, {
    min: 0,
    max: 2,
    value: step,
    format: (n) => NAMES[n]!,
    onChange: (n) => {
      auto.hold();
      step = n;
      paint();
    },
  });
  steps.el.querySelector<HTMLElement>('.g-readout')!.style.minWidth = '4.6em';
  paint();
  // Hold on the last panel a beat longer than on the others.
  let hold = 0;
  let active = false;
  const mode: Mode = {
    group,
    content: L.content,
    controls: [pick.el, steps.el],
    enter() { active = true; },
    leave() { active = false; },
    caption: 'Guess a light field L, let the room act on it once, add the lamp. Only the equilibrium comes back to itself.',
    frame(dt) {
      if (!auto.tick(dt)) return;
      if (step < 2) step++;
      else if (++hold >= 2) {
        hold = 0;
        step = 0;
        gi = (gi + 1) % GUESSES.length;
      }
      paint();
    },
  };
  window.addEventListener('resize', () => {
    const next = tall() ? TALL : WIDE;
    if (next === L) return;
    L = next;
    place();
    paint();
    mode.content = L.content;
    if (active) _page.setContent(L.content);
  });
  return mode;
}
