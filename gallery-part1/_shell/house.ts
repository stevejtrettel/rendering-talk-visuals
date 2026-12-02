/**
 * House style for the gallery builds of the rendering talk's pictures
 * (stevejtrettel.site): paper, EB Garamond title and caption top-left, one
 * pill bar of controls at the bottom centre, IBM Plex Sans for the UI.
 * Adapted from elliptic-curve-viz/demos/_gallery/house.ts; this repo's
 * renderer is its own (a flat 2D stage), so the studio parts are dropped.
 *
 * The canvas does not sit under the title and the bar: these are diagrams with
 * labels to the edge, so the picture gets the box between them, and the box
 * is re-measured whenever the bar wraps (on a phone it takes two or three
 * rows). The page colour runs under all of it, so the seam does not show.
 */

import { createStage, type Stage, type StageOptions } from './stage';
import { createDragger, type Dragger } from './pointer';
import { LOOK, PAPER } from './style';

const PALETTE = {
  paper: { bg: '#f7f5f0', ink: '#2c2c2c', secondary: '#6b6b6b', accent: '#3d5a80', border: '#ddd9d2', card: 'rgba(247,245,240,0.86)', onAccent: '#fff' },
  dark: { bg: '#1e1d1b', ink: '#d5d3cf', secondary: '#9a9894', accent: '#7a9abb', border: '#383735', card: 'rgba(30,29,27,0.8)', onAccent: '#1e1d1b' },
};
export const P = PALETTE[LOOK];

function installHouseStyle(): void {
  const fonts = document.createElement('link');
  fonts.rel = 'stylesheet';
  fonts.href =
    'https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;1,400&family=IBM+Plex+Sans:wght@400;500&display=swap';
  document.head.appendChild(fonts);
  const css = document.createElement('style');
  css.textContent = `
    html, body { margin: 0; height: 100%; overflow: hidden; background: ${P.bg}; }
    .g-title { position: fixed; left: 28px; top: 22px; right: 28px; color: ${P.ink}; pointer-events: none; z-index: 2; }
    .g-title h1 { margin: 0; font: 500 22px/1.2 'EB Garamond', Georgia, serif; letter-spacing: 0.01em; }
    .g-title p { margin: 4px 0 0; font: italic 16px/1.35 'EB Garamond', Georgia, serif; color: ${P.secondary}; max-width: 60ch; }
    .g-mount { position: fixed; left: 0; right: 0; }
    .g-card { background: ${P.card}; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border: 1px solid ${P.border}; }
    .g-bar { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); z-index: 2;
      display: flex; align-items: center; gap: 10px; padding: 7px 14px; border-radius: 999px; max-width: calc(100% - 32px); box-sizing: border-box;
      font: 400 13px/1 'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif; color: ${P.ink}; white-space: nowrap; }
    .g-group { display: flex; align-items: center; gap: 2px; }
    .g-chip { border: 0; background: none; font: inherit; color: ${P.secondary}; padding: 6px 10px; border-radius: 999px; cursor: pointer; }
    .g-chip:hover { color: ${P.ink}; }
    .g-chip.on { color: ${P.onAccent}; background: ${P.accent}; }
    .g-sep { width: 1px; height: 18px; background: ${P.border}; flex: none; }
    .g-range { -webkit-appearance: none; appearance: none; width: 120px; height: 2px; background: ${P.border}; outline: none; margin: 0 4px; }
    .g-range::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: ${P.accent}; cursor: pointer; }
    .g-range::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: ${P.accent}; cursor: pointer; }
    .g-label { color: ${P.secondary}; font-size: 12px; }
    .g-value { color: ${P.ink}; font: 12px 'IBM Plex Sans', sans-serif; min-width: 3.4em; font-variant-numeric: tabular-nums; }
    .g-ctl { display: flex; align-items: center; gap: 4px; }
    @media (max-width: 720px) {
      .g-bar { flex-wrap: wrap; justify-content: center; border-radius: 16px; width: calc(100% - 24px); bottom: 12px; row-gap: 4px; padding: 7px 8px; }
      .g-sep { display: none; }
      .g-title { left: 16px; top: 14px; right: 16px; }
      .g-title h1 { font-size: 20px; }
      .g-title p { font-size: 14.5px; }
      .g-range { width: 96px; }
    } `;
  document.head.appendChild(css);
}

export interface Control<T> {
  get(): T;
  /** Move the control and fire its callback. */
  set(v: T): void;
  /** Move the control without firing. */
  show(v: T): void;
  readonly el: HTMLElement;
}

export interface Bar {
  readonly el: HTMLElement;
  chips<T extends string>(options: readonly T[], value: T, onChange: (v: T) => void, labels?: Partial<Record<T, string>>): Control<T>;
  slider(label: string, opts: { min: number; max: number; step?: number; value: number; format?: (v: number) => string }, onChange: (v: number) => void): Control<number>;
  toggle(label: string, value: boolean, onChange: (v: boolean) => void): Control<boolean>;
  sep(): HTMLElement;
}

function createBar(): Bar {
  const el = document.createElement('div');
  el.className = 'g-bar g-card';
  document.body.appendChild(el);
  return {
    el,
    chips(options, value, onChange, labels = {}) {
      const g = document.createElement('div');
      g.className = 'g-group';
      let cur = value;
      const buttons = options.map((o) => {
        const b = document.createElement('button');
        b.className = 'g-chip';
        b.type = 'button';
        b.textContent = labels[o] ?? o;
        b.addEventListener('click', () => {
          if (cur === o) return;
          cur = o;
          paint();
          onChange(o);
        });
        g.appendChild(b);
        return b;
      });
      const paint = () => buttons.forEach((b, i) => b.classList.toggle('on', options[i] === cur));
      paint();
      el.appendChild(g);
      return {
        el: g,
        get: () => cur,
        show(v) {
          cur = v;
          paint();
        },
        set(v) {
          cur = v;
          paint();
          onChange(v);
        },
      };
    },
    slider(text, opts, onChange) {
      const { min, max, step = (max - min) / 100, value, format } = opts;
      const wrap = document.createElement('label');
      wrap.className = 'g-ctl';
      const name = document.createElement('span');
      name.className = 'g-label';
      name.textContent = text;
      const input = document.createElement('input');
      input.type = 'range';
      input.className = 'g-range';
      Object.assign(input, { min: String(min), max: String(max), step: String(step), value: String(value) });
      const out = document.createElement('span');
      out.className = 'g-value';
      const paint = (v: number) => (out.textContent = format ? format(v) : String(v));
      paint(value);
      if (!format) out.style.display = 'none';
      input.addEventListener('input', () => {
        paint(Number(input.value));
        onChange(Number(input.value));
      });
      wrap.append(name, input, out);
      el.appendChild(wrap);
      return {
        el: wrap,
        get: () => Number(input.value),
        show(v) {
          input.value = String(v);
          paint(v);
        },
        set(v) {
          this.show(v);
          onChange(Number(input.value));
        },
      };
    },
    toggle(text, value, onChange) {
      const b = document.createElement('button');
      b.className = 'g-chip';
      b.type = 'button';
      b.textContent = text;
      let on = value;
      const paint = () => b.classList.toggle('on', on);
      paint();
      b.addEventListener('click', () => {
        on = !on;
        paint();
        onChange(on);
      });
      el.appendChild(b);
      return {
        el: b,
        get: () => on,
        show(v) {
          on = v;
          paint();
        },
        set(v) {
          on = v;
          paint();
          onChange(v);
        },
      };
    },
    sep() {
      const s = document.createElement('div');
      s.className = 'g-sep';
      el.appendChild(s);
      return s;
    },
  };
}

export interface Page {
  stage: Stage;
  bar: Bar;
  drag: Dragger;
  mount: HTMLElement;
  /** Width over height of the picture's box, live. */
  aspect(): number;
  /** Called whenever the picture's box changes shape (and once at start). */
  onLayout(fn: (aspect: number) => void): void;
}

/**
 * The page: title and caption, the bar, and a 2D stage filling the box between
 * them. `content` is the world box (half-extents) the camera keeps in view;
 * demos whose layout changes with the window's shape call stage.setContent
 * from onLayout.
 */
export function createPage(opts: { title: string; caption: string } & Omit<StageOptions, 'fit' | 'mount' | 'background'>): Page {
  const { title, caption: _caption, ...stageOpts } = opts;
  installHouseStyle();
  document.title = title;

  const mount = document.createElement('div');
  mount.className = 'g-mount';
  document.body.appendChild(mount);
  const bar = createBar();

  const place = () => {
    const top = 6;
    const barTop = bar.el.childElementCount ? bar.el.getBoundingClientRect().top : window.innerHeight;
    mount.style.top = `${Math.round(top)}px`;
    mount.style.height = `${Math.max(120, Math.round(barTop - 8 - top))}px`;
  };
  place();

  const stage = createStage({ camera: 'ortho', position: [0, 0, 10], target: [0, 0, 0], lights: false, controls: false, ...stageOpts, fit: 'fill', mount });
  const drag = createDragger(stage);
  const fns: ((a: number) => void)[] = [];
  let last = 0;
  const aspect = () => Math.max(mount.clientWidth, 1) / Math.max(mount.clientHeight, 1);
  const relayout = () => {
    place();
    const a = aspect();
    if (Math.abs(a - last) < 1e-3) return;
    last = a;
    for (const fn of fns) fn(a);
  };
  const ro = new ResizeObserver(relayout);
  ro.observe(bar.el);
  window.addEventListener('resize', relayout);
  // Webfonts change the title's height once they land.
  document.fonts?.ready.then(relayout);

  return {
    stage,
    bar,
    drag,
    mount,
    aspect,
    onLayout(fn) {
      fns.push(fn);
      last = 0;
      queueMicrotask(relayout);
    },
  };
}

/** Is the picture's box tall rather than wide (a phone held upright)? */
export const isTall = (aspect: number) => aspect < 1.15;
export { PAPER };
