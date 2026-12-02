/**
 * #13 of the rendering series: starting at both ends.
 *
 * Consolidates demos/bidirectional (two chains, every connection tried),
 * demos/path-set (the same with p moving: drag it), demos/path-splits (one
 * path, every split of it) and demos/roulette-rooms (the same walks scored at
 * the last vertex and at every vertex). Each clip is ported verbatim into a
 * function (./bidirectional.ts etc.) and run on its own clock; the lil-gui
 * panels and timeline ramps become the controls in the bar.
 *
 * Query: ?view=chains|moving|splits|roulette, ?still (start paused), ?look=dark.
 */

import { createPage, type Box, type Page } from '../_shell/plate';
import { modePage, initialFromUrl, type Mode } from '../_shell/modes';
import { playButton, slider, stepper, toggle } from '../_shell/house';
import { makeClip } from './clip';
import { buildBidirectional } from './bidirectional';
import { buildPathSet } from './path-set';
import { buildPathSplits } from './path-splits';
import { buildRoulette } from './roulette-rooms';

const STILL = new URLSearchParams(location.search).has('still');

const page = createPage({
  title: 'Starting at both ends',
  caption: '',
  stage: { camera: 'ortho', position: [0, 0, 10], target: [0, 0, 0], orthoHeight: 2.2 },
});

/** Phones held upright: each picture has a stacked arrangement for screens taller than wide. */
const isTall = () => window.innerHeight > window.innerWidth * 1.1;

/**
 * Give a picture its two arrangements: `layout(tall)` moves its pieces, and the
 * framed box follows. On resize across the threshold it re-lays and, if the
 * picture is up, reframes.
 */
function portrait(m: Mode, wide: Box, tall: Box, layout: (tall: boolean) => void): Mode {
  let t = isTall();
  layout(t);
  m.content = t ? tall : wide;
  let active = false;
  const enter = m.enter, leave = m.leave;
  m.enter = () => { active = true; enter?.(); };
  m.leave = () => { active = false; leave?.(); };
  window.addEventListener('resize', () => {
    const next = isTall();
    if (next === t) return;
    t = next;
    layout(t);
    m.content = t ? tall : wide;
    if (active) page.setContent(m.content);
  });
  return m;
}

/** A button that does something once (styled as a chip that never stays on). */
function action(bar: HTMLElement, label: string, fn: () => void) {
  const t = toggle(bar, label, false, () => {
    t.set(false);
    fn();
  });
  return t.el;
}

function chains(_page: Page, bar: HTMLElement): Mode {
  const clip = makeClip(page, 2.2);
  const c = buildBidirectional(clip.stage, clip.ui);
  const play = playButton(bar, !STILL, (on) => {
    if (on) {
      clip.clock.t = c.params.step * clip.stage.duration;
      c.params.run = true;
      clip.clock.speed = 1;
    } else hold(clip.clock.t / clip.stage.duration);
  });
  const scrub = slider(bar, { min: 0, max: 1, step: 0.001, value: 0, width: 150, onInput: (x) => hold(x) });
  function hold(x: number) {
    c.params.run = false;
    c.params.step = x;
    clip.clock.speed = 0;
    play.set(false);
    scrub.set(x);
  }
  const fresh = action(bar, 'new walks', () => {
    c.params.seed = Math.random();
    clip.clock.t = 0;
    c.params.step = 0;
  });
  if (STILL) hold(0.95);
  return portrait({
    group: clip.group,
    controls: [play.el, scrub.el, fresh],
    caption: 'Grow one walk from p and one from the lamp, then try every pairing of a vertex on one with a vertex on the other.',
    frame(dt) {
      clip.tick(dt);
      if (c.params.run) scrub.set((clip.clock.t % clip.stage.duration) / clip.stage.duration);
    },
  }, { x0: -3.2, x1: 3.1, y0: -1.75, y1: 1.75 }, { x0: -3.27, x1: 0.71, y0: -3.55, y1: 1.8 }, c.layout);
}

function moving(page: Page, bar: HTMLElement): Mode {
  const clip = makeClip(page, 2.2);
  const c = buildPathSet(clip.stage, clip.ui);
  let active = false;
  const play = playButton(bar, !STILL, (on) => {
    if (on) {
      // Pick up the sweep where p was left.
      clip.clock.t = (c.params.where / 2) * clip.stage.duration;
      c.params.motion = 'point';
      clip.clock.speed = 1;
    } else hold();
  });
  function hold() {
    if (c.params.motion === 'point') c.params.where = c.pingPong((clip.clock.t % clip.stage.duration) / clip.stage.duration);
    c.params.motion = 'held';
    clip.clock.speed = 0;
    play.set(false);
  }
  const aim = slider(bar, { label: 'first direction', min: 0, max: 0.5, step: 0.001, value: c.params.aim, width: 120, onInput: (x) => (c.params.aim = x) });
  if (STILL) hold();
  // Drag p along the floor: anywhere over the room, its x is p's.
  const canvas = page.stage.canvas;
  let dragging = false;
  const setP = (cx: number, cy: number, start: boolean) => {
    const w = page.toWorld(cx, cy);
    if (!w) return false;
    const x = w.x - c.ROOM_X;
    const y = w.y - c.PANEL_Y;
    if (start && (Math.abs(x) > 2 || Math.abs(y) > c.RY + 0.2)) return false;
    hold();
    c.params.where = Math.min(1, Math.max(0, (x - c.P_MIN) / (c.P_MAX - c.P_MIN)));
    return true;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!active) return;
    dragging = setP(e.clientX, e.clientY, true);
    if (dragging) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (active && dragging) setP(e.clientX, e.clientY, false);
    if (active) {
      const w = page.toWorld(e.clientX, e.clientY);
      canvas.style.cursor = w && Math.abs(w.x - c.ROOM_X) < 2 && Math.abs(w.y - c.PANEL_Y) < c.RY + 0.2 ? 'ew-resize' : '';
    }
  });
  const stop = () => (dragging = false);
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  return portrait({
    group: clip.group,
    controls: [play.el, aim.el],
    caption: 'The same construction with p moving along the floor: the set of paths depends on where you stand. Drag p.',
    enter() { active = true; },
    leave() { active = false; canvas.style.cursor = ''; },
    frame(dt) { clip.tick(dt); },
  }, { x0: -3.2, x1: 3.0, y0: -1.75, y1: 1.75 }, { x0: -3.27, x1: 0.71, y0: -3.27, y1: 1.8 }, c.layout);
}

function splits(_page: Page, bar: HTMLElement): Mode {
  const clip = makeClip(page, 2.2);
  const c = buildPathSplits(clip.stage, clip.ui);
  const play = playButton(bar, !STILL, (on) => {
    if (on) {
      clip.clock.t = c.INTRO + c.params.split * c.SLOT;
      c.params.run = true;
      clip.clock.speed = 1;
    } else hold(current());
  });
  const current = () => Math.max(0, Math.min(c.V, Math.floor(((clip.clock.t % clip.stage.duration) - c.INTRO) / c.SLOT)));
  const fmt = (k: number) => `t = ${c.V - k}, s = ${k}`;
  const step = stepper(bar, { min: 0, max: c.V, value: 0, format: fmt, onChange: (k) => hold(k) });
  step.el.querySelector<HTMLElement>('.g-readout')!.style.minWidth = '6.5em';
  function hold(k: number) {
    c.params.run = false;
    c.params.split = k;
    clip.clock.speed = 0;
    play.set(false);
    step.set(k);
  }
  const fresh = action(bar, 'new path', () => {
    c.params.seed = Math.random();
    c.params.split = 0;
    clip.clock.t = 0;
    queueMicrotask(() => step.setMax(c.V));
  });
  if (STILL) hold(2);
  return portrait({
    group: clip.group,
    controls: [play.el, step.el, fresh],
    caption: 'One path from p to the lamp, and every split of it into a walk from p and a walk from the lamp: each could have produced it.',
    frame(dt) {
      clip.tick(dt);
      step.setMax(c.V);
      if (c.params.run) step.set(current());
    },
  }, { x0: -3.2, x1: 3.75, y0: -1.75, y1: 1.75 }, { x0: -3.27, x1: 0.71, y0: -4.95, y1: 1.8 }, c.layout);
}

function roulette(_page: Page, bar: HTMLElement): Mode {
  const clip = makeClip(page, 3.0);
  const c = buildRoulette(clip.stage, clip.ui);
  const play = playButton(bar, !STILL, (on) => {
    clip.clock.speed = on ? 1 : 0;
  });
  const surv = slider(bar, { label: 'survival', min: 0.4, max: 0.9, step: 0.01, value: c.params.survival, width: 120, onInput: (x) => (c.params.survival = x) });
  if (STILL) {
    clip.clock.t = 13;
    clip.clock.speed = 0;
  }
  return portrait({
    group: clip.group,
    controls: [play.el, surv.el],
    caption: 'The same walks, scored two ways: only at the vertex each one ended on, or at every vertex it passed.',
    frame(dt) { clip.tick(dt); },
  }, { x0: -5.0, x1: 5.0, y0: -2.85, y1: 2.97 }, { x0: -1.98, x1: 1.98, y0: -5.85, y1: 5.9 }, c.layout);
}

const KEYS = ['chains', 'moving', 'splits', 'roulette'] as const;
modePage(
  page,
  [
    { key: 'chains', label: 'two walks', build: chains },
    { key: 'moving', label: 'move p', build: moving },
    { key: 'splits', label: 'splits', build: splits },
    { key: 'roulette', label: 'roulette', build: roulette },
  ],
  'chains',
  { defaultCaption: '' },
).show(initialFromUrl(KEYS, 'chains'));
page.stage.start();
