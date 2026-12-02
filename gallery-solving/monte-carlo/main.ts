/**
 * #12 of the rendering series: integrating in high dimension, Riemann against
 * Monte Carlo.
 *
 * Consolidates demos/riemann-1d, riemann-2d, monte-carlo-1d, monte-carlo-2d,
 * curse-of-dimension, importance-intro and importance-sampling. Each clip runs
 * as written (clips/, wrapped by clip.ts); its lil-gui panel and timeline
 * ramps become the controls in the bar. Each picture opens on the clip's own
 * ramp (N growing, the dimensions sweeping, the density narrowing); touching
 * a control takes over from the ramp, ▶ plays it again.
 *
 * Query: ?view=riemann|mc|dimension|importance, ?v=1d|2d|intro|pair, ?still,
 * ?look=dark.
 */

import * as THREE from 'three';
import { createPage, FULL, type Box, type Page } from '../_shell/plate';
import { modePage, initialFromUrl, type Mode } from '../_shell/modes';
import { chips, slider, stepper, toggle, playButton } from '../_shell/house';
import { runClip, isTall, type Clip, type ClipEnv } from './clip';
import { build as riemann1d } from './clips/riemann-1d';
import { build as riemann2d } from './clips/riemann-2d';
import { build as mc1d } from './clips/monte-carlo-1d';
import { build as mc2d } from './clips/monte-carlo-2d';
import { build as curse } from './clips/curse-of-dimension';
import { build as impIntro } from './clips/importance-intro';
import { build as impPair } from './clips/importance-sampling';

const page = createPage({
  title: 'Riemann sums and Monte Carlo',
  caption: '',
  stage: { camera: 'ortho', position: [0, 0, 10], target: [0, 0, 0], orthoHeight: 3 },
});
const q = new URLSearchParams(location.search);
// The bar is centred with left: 50%, which caps its shrink-to-fit width at half
// the window; on a wide window let it be as wide as its controls.
{
  const st = document.createElement('style');
  st.textContent = '@media (min-width: 721px) { .g-bar { width: max-content; } }';
  document.head.appendChild(st);
}

interface Variant {
  key: string;
  label: string;
  caption: string;
  build: (env: ClipEnv) => void;
  /** Crop of the clip's frame; null for a 3D clip (the plate stays 16:9). */
  crop?: (b: Box) => Box;
  persp?: boolean;
  /** Put this clip's controls in the bar and set its opening state. */
  controls(clip: Clip, bar: HTMLElement): HTMLElement[];
}

/** A slider over a count, on a log scale (1 … max), so small N gets the travel it needs. */
function countSlider(bar: HTMLElement, label: string, min: number, max: number, value: number, onN: (n: number) => void) {
  const lo = Math.log(min);
  const hi = Math.log(max);
  const s = slider(bar, { label, min: 0, max: 1, step: 0.001, value: (Math.log(value) - lo) / (hi - lo), width: 130, onInput: (x) => onN(Math.round(Math.exp(lo + (hi - lo) * x))) });
  return s;
}

/** ▶ plays the clip's ramp from the top; a control set by hand pauses it. */
function rampControls(clip: Clip, bar: HTMLElement, rampMode: string, fixedMode: string, key = 'mode') {
  const play = playButton(bar, true, (on) => {
    clip.set(key, on ? rampMode : fixedMode);
    if (on) clip.restart();
  });
  return {
    play,
    take() {
      play.set(false);
      clip.set(key, fixedMode);
    },
  };
}

const VARIANTS: Record<string, Variant[]> = {
  riemann: [
    {
      key: '1d', label: '1D',
      caption: 'The midpoint rule: N bars, each as tall as the function in its middle. The bars merge as N grows.',
      build: riemann1d,
      controls(clip, bar) {
        clip.set('mode', 'converge');
        clip.set('N', 120);
        const r = rampControls(clip, bar, 'converge', 'sum');
        const s = countSlider(bar, 'N', 1, 300, 120, (n) => { r.take(); clip.set('N', n); });
        return [r.play.el, s.el];
      },
    },
    {
      key: '2d', label: '2D', persp: true,
      caption: 'The same rule on a square: an N × N grid of boxes under the graph. Drag to turn it.',
      build: riemann2d,
      controls(clip, bar) {
        clip.set('mode', 'converge');
        clip.set('N', 40);
        const r = rampControls(clip, bar, 'converge', 'sum');
        const s = countSlider(bar, 'N per side', 1, 56, 40, (n) => { r.take(); clip.set('N', n); });
        return [r.play.el, s.el];
      },
    },
  ],
  mc: [
    {
      key: '1d', label: '1D',
      caption: 'Monte Carlo: random samples, each a bar of height f(x) and width 1/(N p(x)), so its area is its share of the estimate.',
      build: mc1d,
      controls(clip, bar) {
        const r = rampControls(clip, bar, 'stream', 'fixed');
        const s = countSlider(bar, 'N', 1, 2000, 400, (n) => { r.take(); clip.set('N', n); });
        const d = chips(bar, [{ value: 'uniform', label: 'uniform' }, { value: 'matched', label: 'p ∝ f' }, { value: 'skewed', label: 'skewed' }], 'uniform', (v) => clip.set('density', v));
        return [r.play.el, s.el, d.el];
      },
    },
    {
      key: '2d', label: '2D', persp: true,
      caption: 'Samples thrown into a region a grid would not fit: each a cylinder whose volume is its share. Drag to turn it.',
      build: mc2d,
      controls(clip, bar) {
        const r = rampControls(clip, bar, 'stream', 'fixed');
        const s = countSlider(bar, 'N', 1, 1500, 400, (n) => { r.take(); clip.set('N', n); });
        return [r.play.el, s.el];
      },
    },
  ],
  dimension: [
    {
      key: 'chart', label: '',
      caption: 'Error against cost, one curve per dimension: the grids flatten as d grows, Monte Carlo keeps slope −1/2.',
      build: curse,
      crop: (b) => ({ ...b, x1: b.x1 - 0.1, y0: b.y0 + 0.55, y1: b.y1 - 0.35 }),
      controls(clip, bar) {
        const play = playButton(bar, true, (on) => {
          clip.set('animate', on);
          if (on) clip.restart();
        });
        const b = stepper(bar, {
          label: 'budget',
          min: 8,
          max: 18,
          value: 16,
          format: (n) => `2<sup>${n}</sup>`,
          onChange: (n) => {
            clip.set('budget', n);
            play.set(true);
            clip.set('animate', true);
          },
        });
        const g = toggle(bar, '−1/2 guide', true, (on) => clip.set('guide', on));
        return [play.el, b.el, g.el];
      },
    },
  ],
  importance: [
    {
      key: 'intro', label: 'one density',
      caption: 'Sample from a normal that narrows onto the bump; each sample pays with its width, 1/(N p).',
      build: impIntro,
      crop: (b) => ({ ...b, y0: -4.5, y1: 4.2 }),
      controls(clip, bar) {
        const r = rampControls(clip, bar, 'steps', 'fixed');
        const lo = Math.log(0.3);
        const hi = Math.log(30);
        const w = slider(bar, { label: 'width', min: 0, max: 1, step: 0.001, value: (Math.log(0.75) - lo) / (hi - lo), width: 120, onInput: (x) => { r.take(); clip.set('sigma', Math.exp(lo + (hi - lo) * x)); } });
        const s = countSlider(bar, 'N', 2, 120, 32, (n) => { r.take(); clip.set('N', n); });
        return [r.play.el, w.el, s.el];
      },
    },
    {
      key: 'pair', label: 'uniform vs normal',
      caption: 'The same random numbers, mapped two ways: uniform across the interval, or normal around the bump.',
      build: impPair,
      controls(clip, bar) {
        const r = rampControls(clip, bar, 'stream', 'fixed');
        const s = countSlider(bar, 'N', 1, 2000, 400, (n) => { r.take(); clip.set('N', n); });
        const roll = toggle(bar, 'reroll', false, (on) => {
          r.play.set(false);
          clip.set('mode', on ? 'reroll' : 'fixed');
        });
        const sig = slider(bar, { label: 'σ', min: 0.3, max: 4, step: 0.05, value: 1.1, width: 100, onInput: (x) => clip.set('sigma', x) });
        return [r.play.el, s.el, roll.el, sig.el];
      },
    },
  ],
};

/** What a variant frames: the clip's tall arrangement on a tall screen, else its 16:9 frame (cropped). */
function contentOf(v: Variant, clip: Clip): Box {
  if (v.persp) return FULL;
  if (isTall() && clip.tallContent) return clip.tallContent;
  return v.crop ? v.crop(clip.content) : clip.content;
}

/** A picture made of one or more clips, with a chip row to pick among them. */
function clipMode(page: Page, bar: HTMLElement, variants: Variant[], initial: string): Mode {
  const group = new THREE.Group();
  const built = new Map<string, { clip: Clip; controls: HTMLElement[] }>();
  let current = '';
  const picker = variants.length > 1 ? chips(bar, variants.map((v) => ({ value: v.key, label: v.label })), initial, (k) => show(k)) : null;
  let active = false;
  const mode: Mode = { group, controls: picker ? [picker.el] : [], content: FULL };
  function show(k: string): void {
    const prev = built.get(current);
    if (prev) {
      prev.clip.group.visible = false;
      prev.clip.leave();
      for (const c of prev.controls) c.style.display = 'none';
    }
    current = k;
    const v = variants.find((x) => x.key === k)!;
    let b = built.get(k);
    if (!b) {
      const clip = runClip(page, v.build);
      group.add(clip.group);
      const controls = v.controls(clip, bar);
      b = { clip, controls };
      built.set(k, b);
      mode.controls!.push(...controls);
    }
    b.clip.group.visible = true;
    for (const c of b.controls) c.style.display = active ? '' : 'none';
    mode.caption = v.caption;
    mode.content = contentOf(v, b.clip);
    picker?.set(k);
    if (active) {
      b.clip.enter();
      page.title.caption(v.caption);
      page.setContent(mode.content);
    }
  }
  show(initial);
  // A phone turned upright (or back): the clip has re-arranged itself; frame it.
  window.addEventListener('resize', () => {
    const v = variants.find((x) => x.key === current)!;
    const next = contentOf(v, built.get(current)!.clip);
    if (next === mode.content) return;
    mode.content = next;
    if (active) page.setContent(next);
  });
  mode.enter = () => {
    active = true;
    for (const [k, x] of built) for (const c of x.controls) c.style.display = k === current ? '' : 'none';
    const b = built.get(current)!;
    b.clip.enter();
    page.relayout();
  };
  mode.leave = () => {
    active = false;
    built.get(current)?.clip.leave();
  };
  mode.frame = (dt) => built.get(current)?.clip.frame(dt);
  return mode;
}

const KEYS = ['riemann', 'mc', 'dimension', 'importance'] as const;
const LABELS: Record<(typeof KEYS)[number], string> = { riemann: 'Riemann', mc: 'Monte Carlo', dimension: 'dimension', importance: 'importance' };
const sub = q.get('v');
modePage(
  page,
  KEYS.map((k) => ({
    key: k,
    label: LABELS[k],
    build: (p: Page, bar: HTMLElement) => {
      const vs = VARIANTS[k]!;
      return clipMode(p, bar, vs, vs.find((v) => v.key === sub)?.key ?? vs[0]!.key);
    },
  })),
  'riemann',
  { defaultCaption: '' },
).show(initialFromUrl(KEYS, 'riemann'));
page.stage.start();
