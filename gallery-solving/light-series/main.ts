/**
 * #9 of the rendering series: solving L = E + TL as a geometric series.
 *
 *   terms        demos/beam-series: T^n E beside the running sum, with the
 *                power of each term; an n stepper (steps, not a slider:
 *                iterating is not time passing).
 *   any start    the discretized room of demos/discrete-room, iterated from
 *                darkness, from E, or from arbitrary glowing walls, with the
 *                lamp on or off (the content of the MAA clips fixed-point,
 *                iterate-from-black, light-dies-out, bounce-series, which the
 *                beam room's baked terms cannot show).
 *   1/(1 − x)    demos/geometric-series, the scalar model.
 *   contraction  demos/contraction-2d, Banach in the plane.
 *
 * Query: ?view=terms|iterate|scalar|contraction, ?n=0..8 (terms),
 * ?start=black|lamp|any&dark&k= (iterate), ?still, ?look=dark.
 */

import '../_shell/beamroom-data';
import { createPage, autoStepper } from '../_shell/plate';
import { modePage, initialFromUrl, type Mode } from '../_shell/modes';
import { runClip } from '../_shell/clip';
import { stepper, playButton, slider } from '../_shell/house';
import type { Page, Box } from '../_shell/plate';
import { build as beamSeries, tallContent as termsTall } from './clip-beam-series';
import { build as geometric, TALL_CONTENT as scalarTall } from './clip-geometric';
import { build as contraction, TALL_CONTENT as contractionTall } from './clip-contraction';
import { buildIterate, TALL_CONTENT as iterateTall } from './iterate';

/**
 * Tall screens (phones) get each picture's portrait arrangement: the view moves
 * its own pieces on resize; this swaps the box the page frames, and reframes
 * when the view is up.
 */
const isTall = () => window.innerHeight > window.innerWidth * 1.1;
function portrait(build: (page: Page, bar: HTMLElement) => Mode, tall: Box) {
  return (page: Page, bar: HTMLElement): Mode => {
    const mode = build(page, bar);
    const wide = mode.content!;
    const { enter, leave } = mode;
    let active = false;
    mode.content = isTall() ? tall : wide;
    mode.enter = () => { active = true; enter?.(); };
    mode.leave = () => { active = false; leave?.(); };
    window.addEventListener('resize', () => {
      const next = isTall() ? tall : wide;
      if (next === mode.content) return;
      mode.content = next;
      if (active) page.setContent(next);
    });
    return mode;
  };
}

const q = new URLSearchParams(location.search);
const page = createPage({
  title: 'Solving it: a geometric series',
  caption: '',
  stage: { camera: 'ortho', position: [0, 0, 10], target: [0, 0, 0], orthoHeight: 3 },
});

const SUP = ['', '', '²', '³', '⁴', '⁵', '⁶', '⁷'];
const termName = (n: number) => (n === 0 ? 'E' : n === 1 ? 'TE' : `T${SUP[n]}E`);

function buildTerms(page: Page, bar: HTMLElement): Mode {
  const clip = runClip(page, beamSeries);
  const LAST = 8; // BOUNCES: the terms 0..7, then the whole series
  let n = q.has('n') ? Math.max(0, Math.min(LAST, Number(q.get('n')))) : 0;
  const auto = autoStepper(1.8);
  if (q.has('n')) auto.hold();
  const steps = stepper(bar, {
    label: 'n',
    min: 0,
    max: LAST,
    value: n,
    format: (k) => (k === LAST ? 'all' : termName(k)),
    onChange: (k) => {
      auto.hold();
      n = k;
      clip.set('step', n);
    },
  });
  steps.el.querySelector<HTMLElement>('.g-readout')!.style.minWidth = '2.6em';
  clip.set('step', n);
  let rest = 0;
  return {
    group: clip.group,
    controls: [steps.el],
    content: { x0: -5.2, x1: 5.2, y0: -2.95, y1: 1.95 },
    caption: 'Left, TⁿE: the lamp’s light after exactly n bounces. Right, the running sum E + TE + … + TⁿE, closing in on the equilibrium.',
    enter: clip.enter,
    leave: clip.leave,
    frame(dt) {
      clip.frame(dt);
      if (!auto.tick(dt)) return;
      if (n === LAST && ++rest < 2) return;
      rest = 0;
      n = n === LAST ? 0 : n + 1;
      steps.set(n);
      clip.set('step', n);
    },
  };
}

function buildScalar(page: Page, bar: HTMLElement): Mode {
  const clip = runClip(page, geometric);
  const MAX = 10;
  let n = 0;
  const auto = autoStepper(1.1);
  const steps = stepper(bar, {
    label: 'N',
    min: 0,
    max: MAX,
    value: n,
    onChange: (k) => {
      auto.hold();
      n = k;
      clip.set('terms', n);
    },
  });
  clip.set('terms', n);
  let rest = 0;
  return {
    group: clip.group,
    controls: [steps.el],
    content: { x0: -3.75, x1: 3.75, y0: -2.55, y1: 2.3 },
    caption: '1/(1 − x) = 1 + x + x² + … on |x| < 1: the partial sums close in on it. The same series, with a number in place of T.',
    enter: clip.enter,
    leave: clip.leave,
    frame(dt) {
      clip.frame(dt);
      if (!auto.tick(dt)) return;
      if (n === MAX && ++rest < 3) return;
      rest = 0;
      n = n === MAX ? 0 : n + 1;
      steps.set(n);
      clip.set('terms', n);
    },
  };
}

function buildContraction(page: Page, bar: HTMLElement): Mode {
  const clip = runClip(page, contraction);
  const play = playButton(bar, true, (p) => {
    clip.set('animate', p);
    if (p) clip.restart();
  });
  const steps = stepper(bar, {
    label: 'iterations',
    min: 0,
    max: 8,
    value: 3,
    onChange: (k) => {
      play.set(false);
      clip.set('animate', false);
      clip.set('iteration', k);
    },
  });
  const shrink = slider(bar, {
    label: 'shrink',
    min: 0.2,
    max: 1.1,
    step: 0.01,
    value: 0.62,
    width: 110,
    onInput: (x) => clip.set('scale', x),
  });
  return {
    group: clip.group,
    controls: [play.el, steps.el, shrink.el],
    content: { x0: -4.8, x1: 4.6, y0: -2.75, y1: 2.6 },
    caption: 'A contraction of the plane, applied again and again: the square crushes onto the one point it holds still. Push the shrink past 1 and it stops.',
    enter: clip.enter,
    leave: clip.leave,
    frame: clip.frame,
  };
}

const KEYS = ['terms', 'iterate', 'scalar', 'contraction'] as const;
modePage(
  page,
  [
    { key: 'terms', label: 'terms', build: portrait(buildTerms, termsTall) },
    { key: 'iterate', label: 'any start', build: portrait(buildIterate, iterateTall) },
    { key: 'scalar', label: '1/(1−x)', build: portrait(buildScalar, scalarTall) },
    { key: 'contraction', label: 'contraction', build: portrait(buildContraction, contractionTall) },
  ],
  'terms',
  { defaultCaption: '' },
).show(initialFromUrl(KEYS, 'terms'));
page.stage.start();
