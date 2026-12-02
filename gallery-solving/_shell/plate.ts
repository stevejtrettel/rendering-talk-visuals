/**
 * The talk's stage (src/stage.ts, unchanged) as a plate on the page: the same
 * 16:9 ortho/persp stage the clips were drawn on, so every picture keeps its
 * framing, but fitted into the space between the title and the control bar
 * instead of the whole window. Stage.resize is replaced on the instance, which
 * leaves the shared class alone.
 */

import { createStage, type Stage, type StageOptions } from '@/stage';
import { setLineResolution } from '@/lines';
import { installHouseStyle, lookFromUrl, addBar } from './house';

export const ASPECT = 16 / 9;

/** The part of the world a picture needs, in world units. */
export interface Box { x0: number; x1: number; y0: number; y1: number }
/** The clips' frame: ortho half-height 3 at 16:9. */
export const FULL: Box = { x0: -16 / 3, x1: 16 / 3, y0: -3, y1: 3 };

export interface Page {
  stage: Stage;
  bar: HTMLDivElement;
  /** The page draws no title box (the site shows title and info); caption() is a no-op kept for callers. */
  title: { caption: (s: string) => void };
  /** Canvas pixel → world (ortho stages), for pointer handling. */
  toWorld(clientX: number, clientY: number): { x: number; y: number } | null;
  relayout(): void;
  /** Frame this part of the world; the plate takes the shape that suits it. */
  setContent(b: Box, pad?: number): void;
}

export function createPage(opts: { title: string; caption: string; stage: StageOptions }): Page {
  const look = lookFromUrl();
  installHouseStyle(look);
  document.title = opts.title;
  const title = { caption: (_s: string) => {} };
  const bar = addBar();
  const stage = createStage({ lights: false, controls: false, ...opts.stage });
  const s = stage as unknown as { resize: () => void; renderer: Stage['renderer'] };
  let content: Box = FULL;
  let pad = 0.06;
  const fit = () => {
    // The picture fills the window, edge to edge; the content box is framed in
    // the space above the control bar, and the scene simply continues around it.
    const cw = content.x1 - content.x0;
    const ch = content.y1 - content.y0;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const narrow = W <= 720;
    const top = narrow ? 12 : 20;
    const barTop = bar.getBoundingClientRect().top;
    const bottom = (barTop > 0 ? barTop : H - 70) - (narrow ? 8 : 12);
    const side = narrow ? 8 : 28;
    const availW = W - 2 * side;
    const availH = Math.max(120, bottom - top);
    const ax = W / 2;
    const ay = top + availH / 2;
    const cam = stage.camera as any;
    // Pixels per world unit: the padded content box fits the available space.
    const ppu = Math.min(availW / (cw * (1 + pad)), availH / (ch * (1 + pad)));
    const cx = (content.x0 + content.x1) / 2;
    const cy = (content.y0 + content.y1) / 2;
    const hh = H / 2 / ppu;
    if (cam.isOrthographicCamera) {
      cam.left = cx - ax / ppu - cam.position.x;
      cam.right = cx + (W - ax) / ppu - cam.position.x;
      cam.top = cy + ay / ppu - cam.position.y;
      cam.bottom = cy - (H - ay) / ppu - cam.position.y;
      cam.updateProjectionMatrix();
    } else {
      cam.aspect = W / H;
      cam.updateProjectionMatrix();
    }
    stage.canvas.style.width = `${W}px`;
    stage.canvas.style.height = `${H}px`;
    stage.canvas.style.left = '0px';
    stage.canvas.style.top = '0px';
    s.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    s.renderer.setSize(W, H, false);
    // Lines keep their weight in world units, as text does: a cropped picture
    // is the clip's picture magnified, not redrawn.
    const resH = (1080 * 2 * hh) / (FULL.y1 - FULL.y0);
    setLineResolution(resH * (W / H), resH);
  };
  s.resize = fit;
  fit();
  // Fonts and the bar's contents change the layout after first paint.
  new ResizeObserver(fit).observe(bar);
  document.fonts?.ready.then(fit);

  const toWorld = (cx: number, cy: number) => {
    const cam = stage.camera as any;
    if (!cam.isOrthographicCamera) return null;
    const r = stage.canvas.getBoundingClientRect();
    const u = (cx - r.left) / r.width;
    const v = (cy - r.top) / r.height;
    return { x: cam.left + (cam.right - cam.left) * u + cam.position.x, y: cam.top + (cam.bottom - cam.top) * v + cam.position.y };
  };
  const setContent = (b: Box, p = 0.06) => {
    content = b;
    pad = p;
    fit();
  };
  return { stage, bar, title, toWorld, relayout: fit, setContent };
}

/**
 * A clock for a picture that steps on its own until the visitor takes over:
 * `tick(dt)` returns true when it is time for the next step. Any control the
 * visitor touches calls `hold()`, which stops the stepping.
 */
export function autoStepper(period: number) {
  let acc = 0;
  let running = !new URLSearchParams(location.search).has('still');
  return {
    get running() { return running; },
    hold() { running = false; },
    resume() { running = true; acc = 0; },
    reset() { acc = 0; },
    tick(dt: number): boolean {
      if (!running) return false;
      acc += dt;
      if (acc >= period) {
        acc -= period;
        return true;
      }
      return false;
    },
  };
}
