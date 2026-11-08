/**
 * Controls for a web demo.
 *
 * lil-gui is right for the talk: a developer's panel, floating over the corner
 * of a slide, hidden with `H` before a screen recording. It is wrong for a page
 * a stranger lands on. The affordances are tiny, the folders are closed, the
 * hit targets are hostile on a phone, and the whole thing reads as debug
 * furniture rather than as part of the picture.
 *
 * So: a strip under the canvas, in the deck's own colours, with hit targets
 * sized for a thumb. Everything is one row of a wrapping flex, so the same
 * markup is a row on a laptop and a column on a phone with no breakpoints.
 *
 * Every control returns a handle with `.set()`, because a demo that has a
 * *reset* button has to be able to move its own sliders, and a control the
 * demo cannot drive is a control that goes out of sync with the picture.
 */

import { C, css } from '../style';

// ---------------------------------------------------------------------------
// Stylesheet
// ---------------------------------------------------------------------------

/**
 * Injected once per page. Written as a sheet rather than inline styles so that
 * `:hover`, `:focus-visible` and the range-thumb pseudo-elements are reachable
 * — none of which can be set from `element.style`.
 */
const SHEET = `
.wd-panel {
  display: flex; flex-wrap: wrap; align-items: center;
  gap: 10px 18px; padding: 12px 16px;
  background: #0c0f11; border-top: 1px solid ${css(C.slateDeep)};
  font: 13px/1.4 ui-sans-serif, -apple-system, "Helvetica Neue", sans-serif;
  color: ${css(C.bone)};
  /* The strip is chrome. It must never take vertical space from the picture
     when the window is short, so it scrolls rather than growing. */
  max-height: 40vh; overflow-y: auto;
}
.wd-ctl { display: flex; align-items: center; gap: 8px; }
.wd-label {
  color: ${css(C.ash)}; white-space: nowrap;
  font-size: 12px; letter-spacing: 0.01em;
}
.wd-value {
  color: ${css(C.ochre)}; font: 12px ui-monospace, Menlo, monospace;
  min-width: 3.2em; text-align: right; font-variant-numeric: tabular-nums;
}
.wd-group {
  color: ${css(C.slate)}; font-size: 11px; font-weight: 600;
  text-transform: uppercase; letter-spacing: 0.12em;
  padding-left: 2px; border-left: 2px solid ${css(C.slateDeep)};
  align-self: stretch; display: flex; align-items: center; padding-right: 2px;
}

/* --- slider --- */
.wd-range {
  -webkit-appearance: none; appearance: none;
  width: 128px; height: 22px; background: none; cursor: pointer;
}
.wd-range:focus { outline: none; }
.wd-range::-webkit-slider-runnable-track {
  height: 3px; border-radius: 2px; background: ${css(C.slateDeep)};
}
.wd-range::-moz-range-track {
  height: 3px; border-radius: 2px; background: ${css(C.slateDeep)};
}
/* 16px of thumb on a 3px track: the grabbable part is the thumb, and on a
   touch screen anything smaller than this is a miss. */
.wd-range::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none;
  width: 16px; height: 16px; margin-top: -6.5px;
  border-radius: 50%; background: ${css(C.bone)};
  border: none; transition: background 120ms, transform 120ms;
}
.wd-range::-moz-range-thumb {
  width: 16px; height: 16px; border: none;
  border-radius: 50%; background: ${css(C.bone)};
}
.wd-range:hover::-webkit-slider-thumb { background: ${css(C.ochre)}; }
.wd-range:hover::-moz-range-thumb { background: ${css(C.ochre)}; }
.wd-range:focus-visible::-webkit-slider-thumb { background: ${css(C.ochre)}; transform: scale(1.15); }

/* --- segmented choice --- */
.wd-seg {
  display: inline-flex; border: 1px solid ${css(C.slateDeep)};
  border-radius: 6px; overflow: hidden;
}
.wd-seg button {
  appearance: none; border: none; background: none;
  color: ${css(C.ash)}; font: inherit; font-size: 12px;
  padding: 6px 11px; cursor: pointer; white-space: nowrap;
  border-left: 1px solid ${css(C.slateDeep)};
  transition: background 120ms, color 120ms;
}
.wd-seg button:first-child { border-left: none; }
.wd-seg button:hover { background: #171b1e; color: ${css(C.bone)}; }
.wd-seg button[aria-pressed="true"] {
  background: ${css(C.slateDeep)}; color: ${css(C.bone)};
}

/* --- toggle --- */
.wd-toggle {
  appearance: none; border: 1px solid ${css(C.slateDeep)};
  border-radius: 6px; background: none; cursor: pointer;
  color: ${css(C.ash)}; font: inherit; font-size: 12px;
  padding: 6px 11px; white-space: nowrap;
  transition: background 120ms, color 120ms, border-color 120ms;
}
.wd-toggle:hover { color: ${css(C.bone)}; border-color: ${css(C.slate)}; }
.wd-toggle[aria-pressed="true"] {
  background: ${css(C.slateDeep)}; color: ${css(C.bone)};
  border-color: ${css(C.slateDeep)};
}

/* --- button --- */
.wd-button {
  appearance: none; border: 1px solid ${css(C.slateDeep)};
  border-radius: 6px; background: none; cursor: pointer;
  color: ${css(C.bone)}; font: inherit; font-size: 12px;
  padding: 6px 12px; white-space: nowrap;
  transition: background 120ms, border-color 120ms;
}
.wd-button:hover { background: #171b1e; border-color: ${css(C.ochre)}; }
.wd-button:active { background: #1e2429; }

/* --- readout --- */
.wd-readout {
  font: 12px ui-monospace, Menlo, monospace; color: ${css(C.bone)};
  font-variant-numeric: tabular-nums; white-space: pre;
}
`;

let sheetAdded = false;
function ensureSheet(): void {
  if (sheetAdded) return;
  sheetAdded = true;
  const s = document.createElement('style');
  s.textContent = SHEET;
  document.head.appendChild(s);
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

/** Every control can be driven from the demo as well as by the visitor. */
export interface Control<T> {
  /** Move the control and fire its callback, as though it had been used. */
  set(value: T): void;
  /** Move the control without firing — for reflecting state the demo owns. */
  show(value: T): void;
  get(): T;
  readonly el: HTMLElement;
}

export interface SliderOptions {
  min: number;
  max: number;
  step?: number;
  value?: number;
  /** How the number is printed. Defaults to a sensible fixed-point. */
  format?: (v: number) => string;
  /** Hide the numeric readout, for a slider whose value has no units worth showing. */
  bare?: boolean;
}

export interface Panel {
  readonly el: HTMLElement;
  slider(label: string, opts: SliderOptions, onChange: (v: number) => void): Control<number>;
  toggle(label: string, value: boolean, onChange: (v: boolean) => void): Control<boolean>;
  choice<T extends string>(
    label: string,
    options: readonly T[],
    value: T,
    onChange: (v: T) => void,
  ): Control<T>;
  button(label: string, onClick: () => void): HTMLButtonElement;
  /** A section heading, to break a long strip into named runs. */
  group(label: string): void;
  /** A live number or short string the demo writes into. */
  readout(label: string, initial?: string): Control<string>;
}

/** Default number formatting: enough decimals to see a step, never more. */
function defaultFormat(step: number): (v: number) => string {
  const dp = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  return (v) => v.toFixed(dp);
}

function row(cls: string, ...kids: (Node | string)[]): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  for (const k of kids) d.append(k);
  return d;
}

function labelEl(text: string): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = 'wd-label';
  s.textContent = text;
  return s;
}

export function createPanel(mount: HTMLElement): Panel {
  ensureSheet();
  const el = document.createElement('div');
  el.className = 'wd-panel';
  mount.appendChild(el);

  const panel: Panel = {
    el,

    slider(text, opts, onChange) {
      const { min, max, step = (max - min) / 100, value = min, bare = false } = opts;
      const format = opts.format ?? defaultFormat(step);

      const input = document.createElement('input');
      input.type = 'range';
      input.className = 'wd-range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      input.setAttribute('aria-label', text);

      const out = document.createElement('span');
      out.className = 'wd-value';
      out.textContent = format(value);
      if (bare) out.style.display = 'none';

      const wrap = row('wd-ctl', labelEl(text), input, out);
      el.appendChild(wrap);

      const paint = (v: number) => (out.textContent = format(v));
      input.addEventListener('input', () => {
        paint(Number(input.value));
        onChange(Number(input.value));
      });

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
      b.className = 'wd-toggle';
      b.type = 'button';
      b.textContent = text;
      let on = value;
      const paint = () => b.setAttribute('aria-pressed', String(on));
      paint();
      const wrap = row('wd-ctl', b);
      el.appendChild(wrap);

      b.addEventListener('click', () => {
        on = !on;
        paint();
        onChange(on);
      });

      return {
        el: wrap,
        get: () => on,
        show(v) {
          on = v;
          paint();
        },
        set(v) {
          this.show(v);
          onChange(on);
        },
      };
    },

    choice(text, options, value, onChange) {
      const seg = document.createElement('div');
      seg.className = 'wd-seg';
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', text);
      let current = value;

      const buttons = options.map((opt) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = opt;
        b.addEventListener('click', () => {
          if (current === opt) return;
          current = opt;
          paint();
          onChange(current);
        });
        seg.appendChild(b);
        return b;
      });

      const paint = () =>
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i] === current)));
      paint();

      const wrap = row('wd-ctl', labelEl(text), seg);
      el.appendChild(wrap);

      return {
        el: wrap,
        get: () => current,
        show(v) {
          current = v;
          paint();
        },
        set(v) {
          this.show(v);
          onChange(current);
        },
      };
    },

    button(text, onClick) {
      const b = document.createElement('button');
      b.className = 'wd-button';
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', onClick);
      el.appendChild(row('wd-ctl', b));
      return b;
    },

    group(text) {
      const g = document.createElement('div');
      g.className = 'wd-group';
      g.textContent = text;
      el.appendChild(g);
    },

    readout(text, initial = '—') {
      const out = document.createElement('span');
      out.className = 'wd-readout';
      out.textContent = initial;
      const wrap = row('wd-ctl', labelEl(text), out);
      el.appendChild(wrap);
      return {
        el: wrap,
        get: () => out.textContent ?? '',
        show(v) {
          out.textContent = v;
        },
        set(v) {
          out.textContent = v;
        },
      };
    },
  };

  return panel;
}
