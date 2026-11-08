/**
 * The shell a web demo lives in.
 *
 * A slide and a web page want opposite things. The talk's stage locks 16:9 and
 * letterboxes, because what is framed has to be what lands in Keynote; a page
 * has to take whatever box the browser gives it, including a phone held
 * upright. The talk's demos carry no words in the frame, because the speaker
 * says them; a page has no speaker, so the words have to be somewhere — but
 * putting them *in* the picture would break the deck's own rule and crowd the
 * thing they describe.
 *
 * The compromise here: title in a thin header, the paragraph behind an "about"
 * disclosure that starts closed, controls in a strip beneath. The picture gets
 * everything left over, which is nearly all of it.
 *
 * ## Export still works
 *
 * These pages have no capture UI — a visitor has no dev server to write files
 * to. But the demos are still pure functions of `t` and the keys are still
 * bound, so running one under `npm run dev` and pressing `S` or `V` produces a
 * still or a movie exactly as a talk demo does. That costs a few lines and
 * means a web demo can be pulled into a future deck without being rewritten.
 */

import { createStage, type Stage, type StageOptions } from '../stage';
import { saveStill, saveVideo } from '../capture';
import { C, css } from '../style';
import { createPanel, type Panel } from './panel';
import { createDragger, type Dragger } from './pointer';

export interface WebDemoOptions extends Omit<StageOptions, 'fit' | 'mount'> {
  /** Shown in the header and as the document title. */
  title: string;
  /**
   * What the picture is and what to try. Plain paragraphs — pass an array and
   * each becomes one. Kept behind a disclosure so the picture opens first.
   */
  about?: string | string[];
  /** A short line under the title, always visible. One clause, no full stop. */
  subtitle?: string;
  /** Names exported files if the demo is run under the dev server. */
  name?: string;
  /**
   * Below this canvas width in CSS pixels, the page says the picture wants
   * more room. Set it to what the demo's smallest label actually needs, not to
   * a device: a dense three-column diagram needs far more than a sparse one.
   */
  minWidth?: number;
}

export interface WebDemo {
  stage: Stage;
  panel: Panel;
  drag: Dragger;
  /** The element the canvas fills, should a demo need its pixel size. */
  viewport: HTMLElement;
}

const SHEET = `
html, body { margin: 0; height: 100%; background: #000; }
body {
  color: ${css(C.bone)};
  font: 14px/1.55 ui-sans-serif, -apple-system, "Helvetica Neue", sans-serif;
  -webkit-font-smoothing: antialiased;
}
/* A column that exactly fills the viewport: header and strip take what they
   need, the picture takes the rest. min-height:0 on the middle child is what
   stops a flex item refusing to shrink below its content. */
.wd-page { display: flex; flex-direction: column; height: 100%; }
.wd-header {
  display: flex; align-items: baseline; gap: 6px 14px; flex-wrap: wrap;
  padding: 12px 16px 11px; border-bottom: 1px solid #191d20;
}
.wd-title { font-size: 15px; font-weight: 600; margin: 0; letter-spacing: -0.005em; }
.wd-subtitle { color: ${css(C.ash)}; font-size: 12.5px; }
/* An auto left margin pushes the button to the right edge on a wide header and
   is exactly what makes it overflow a narrow one, since an auto margin wins
   over wrapping. Giving the subtitle the growth instead lets the button wrap
   onto its own line when there is no room, rather than running off the page. */
.wd-subtitle { flex: 1 1 auto; }
.wd-about-btn {
  flex: 0 0 auto; appearance: none; background: none; cursor: pointer;
  border: 1px solid ${css(C.slateDeep)}; border-radius: 6px;
  color: ${css(C.ash)}; font: inherit; font-size: 12px; padding: 4px 10px;
  transition: color 120ms, border-color 120ms;
}
.wd-about-btn:hover { color: ${css(C.bone)}; border-color: ${css(C.slate)}; }
.wd-about {
  padding: 2px 16px 14px; max-width: 68ch;
  color: ${css(C.ash)}; font-size: 13px;
  border-bottom: 1px solid #191d20;
}
.wd-about p { margin: 0 0 8px; }
.wd-about p:last-child { margin-bottom: 0; }
.wd-about b { color: ${css(C.bone)}; font-weight: 600; }
.wd-viewport { flex: 1 1 auto; min-height: 0; position: relative; }
/* A dense diagram below a certain size is legible in the sense that every
   line is on screen and illegible in the sense that nobody can read it. Rather
   than shrink silently, say so. */
.wd-small {
  display: none; padding: 10px 16px; font-size: 12.5px;
  color: ${css(C.ochre)}; border-bottom: 1px solid #191d20;
  background: #14100a;
}
.wd-small[data-show="1"] { display: block; }
.wd-toast {
  position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
  padding: 7px 15px; border-radius: 6px; z-index: 200; pointer-events: none;
  background: rgba(12,14,16,0.92); border: 1px solid ${css(C.slateDeep)};
  color: ${css(C.bone)}; font: 12px ui-monospace, Menlo, monospace;
  opacity: 0; transition: opacity 160ms;
}
`;

/**
 * `about` text is authored in this repo, but it is still assembled into DOM,
 * so it goes in as text with only `*emphasis*` promoted to a tag. A stray
 * angle bracket in a paragraph should not be able to restructure the page.
 */
function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement('p');
  for (const [i, part] of text.split(/\*([^*]+)\*/g).entries()) {
    if (i % 2 === 0) p.append(part);
    else {
      const b = document.createElement('b');
      b.textContent = part;
      p.append(b);
    }
  }
  return p;
}

export function createWebDemo(opts: WebDemoOptions): WebDemo {
  const { title, about, subtitle, name, minWidth = 700, ...stageOpts } = opts;

  const style = document.createElement('style');
  style.textContent = SHEET;
  document.head.appendChild(style);
  document.title = title;

  const page = document.createElement('div');
  page.className = 'wd-page';
  document.body.appendChild(page);

  // --- header --------------------------------------------------------------
  const header = document.createElement('header');
  header.className = 'wd-header';
  const h1 = document.createElement('h1');
  h1.className = 'wd-title';
  h1.textContent = title;
  header.append(h1);
  if (subtitle) {
    const s = document.createElement('span');
    s.className = 'wd-subtitle';
    s.textContent = subtitle;
    header.append(s);
  }
  page.append(header);

  // --- about ---------------------------------------------------------------
  if (about) {
    const body = document.createElement('div');
    body.className = 'wd-about';
    for (const t of Array.isArray(about) ? about : [about]) body.append(paragraph(t));
    body.hidden = true;

    const btn = document.createElement('button');
    btn.className = 'wd-about-btn';
    btn.type = 'button';
    btn.textContent = 'about';
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', () => {
      body.hidden = !body.hidden;
      btn.setAttribute('aria-expanded', String(!body.hidden));
      btn.textContent = body.hidden ? 'about' : 'close';
    });
    header.append(btn);
    page.append(body);
  }

  // --- too-small notice ----------------------------------------------------
  const small = document.createElement('div');
  small.className = 'wd-small';
  small.textContent =
    'This picture wants a wider window — turn the phone sideways, or open it on a larger screen.';
  page.append(small);

  // --- picture -------------------------------------------------------------
  const viewport = document.createElement('div');
  viewport.className = 'wd-viewport';
  page.append(viewport);

  const stage = createStage({ ...stageOpts, fit: 'fill', mount: viewport });

  // Watch the box the canvas actually got, not the window: the strip and the
  // open `about` panel both take from it.
  const watchSize = new ResizeObserver(() => {
    small.dataset.show = viewport.clientWidth < minWidth ? '1' : '0';
  });
  watchSize.observe(viewport);
  const panel = createPanel(page);
  const drag = createDragger(stage);

  // --- toast, for the export keys ------------------------------------------
  const toastEl = document.createElement('div');
  toastEl.className = 'wd-toast';
  document.body.appendChild(toastEl);
  let toastTimer: number | undefined;
  const toast = (msg: string, ms = 2400) => {
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    if (ms > 0) toastTimer = window.setTimeout(() => (toastEl.style.opacity = '0'), ms);
  };

  // --- keys ----------------------------------------------------------------
  // Undocumented on the page on purpose: they are for Steve at a dev server,
  // not for a visitor, and they fail harmlessly in a static build where the
  // capture endpoints do not exist.
  const exportName = name ?? (window as any).__DEMO__ ?? 'web-demo';
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
    const k = e.key.toLowerCase();
    if (k === 's') {
      saveStill(stage, exportName)
        .then((p) => toast(`saved ${p}`))
        .catch((err) => toast(`${err}`, 5000));
    } else if (k === 'v') {
      toast('rendering frames…', 0);
      saveVideo(stage, exportName, { fps: 60, startTime: 0, format: 'mp4' })
        .then((p) => toast(`saved ${p}`, 6000))
        .catch((err) => toast(`${err}`, 6000));
    } else if (e.code === 'Space') {
      e.preventDefault();
      stage.speed = stage.speed > 0 ? 0 : 1;
    }
  });

  (window as any).__web = { stage, panel, drag };
  return { stage, panel, drag, viewport };
}
