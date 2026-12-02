/**
 * The stage: renderer, camera, controls, and the animation clock.
 *
 * Two decisions here matter, and everything else is convenience.
 *
 * 1. The canvas holds a locked 16:9 box, letterboxed in the window. What you
 *    frame while fiddling is exactly what lands in Keynote — the export never
 *    reframes on you.
 *
 * 2. Demos animate off an explicit `t` handed to them, never `performance.now()`.
 *    That is what makes frame-stepped export exact: the exporter can set t to
 *    any value, take as long as it likes to render, and still get a perfectly
 *    even sequence. Reach for wallclock inside a demo and video export silently
 *    starts stuttering.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BACKGROUND, darkRig } from './style';
import { setLineResolution } from '@/lines';

export interface StageOptions {
  /** 'persp' for 3D scenes, 'ortho' for flat 2D diagrams. Default 'persp'. */
  camera?: 'persp' | 'ortho';
  /** Camera position (perspective). Default [0, 2.5, 7]. */
  position?: [number, number, number];
  /** Orbit target. Default [0, 0, 0]. */
  target?: [number, number, number];
  /** Half-height of the view in world units (orthographic). Default 3. */
  orthoHeight?: number;
  /** Vertical field of view in degrees (perspective). Default 40. */
  fov?: number;
  /** Add the standard dark three-point rig. Default true. */
  lights?: boolean;
  /** Allow mouse orbiting. Default true; set false for locked 2D diagrams. */
  controls?: boolean;
  /** Scene background. Default black. */
  background?: number;

  /**
   * How the canvas sits in the page.
   *
   * `'letterbox'` (default) is the talk: a locked 16:9 box centred in the
   * window with black bars, so what you frame is exactly what lands in Keynote.
   *
   * `'fill'` is the web build in `web/`. The canvas takes whatever box the page
   * gives it at whatever aspect the browser happens to be, which a slide never
   * has to cope with and a phone in portrait always does. Nothing is cropped:
   * `content` names the world box that must stay visible and the camera widens
   * to fit it, so a narrow window gets margin rather than a missing half.
   */
  fit?: 'letterbox' | 'fill';

  /** Where to put the canvas. Default `document.body`. */
  mount?: HTMLElement;

  /**
   * In `fill` mode, the world-space box the camera must keep in frame, as
   * half-extents. The demo lays out against this and stops caring about aspect.
   */
  content?: { halfWidth: number; halfHeight: number };
}

/** Fixed export resolution. 16:9 throughout, so preview and export agree. */
export const EXPORT_W = 1920;
export const EXPORT_H = 1080;
export const ASPECT = EXPORT_W / EXPORT_H;

export type FrameFn = (t: number, dt: number) => void;

export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls?: OrbitControls;
  readonly canvas: HTMLCanvasElement;

  /** Current animation time in seconds. Demos should read this, not the clock. */
  t = 0;
  /** Playback speed multiplier; 0 pauses. */
  speed = 1;
  /** Loop period in seconds. Set this so exported video loops seamlessly. */
  duration = 8;
  /** When true, t wraps at `duration` instead of running forever. */
  loop = true;
  /**
   * The instant a demo's motion is finished, for demos that ramp to a result
   * rather than returning to where they started. Export stops there, with the
   * last frame landing on it exactly, instead of running out the rest of the
   * loop — so the movie ends on the final state instead of sitting on it.
   *
   * Live preview still runs the whole `duration`, so the answer stays up long
   * enough to read before the loop restarts. A demo that *returns* — anything
   * riding `progress(t)` with no hold, including auto-orbit — must leave this
   * unset, or its export is cut mid-cycle and no longer loops.
   */
  captureEnd?: number;

  /**
   * The frame's width over its height, live. 16:9 in letterbox mode, whatever
   * the page is in fill mode. Demos that place things against the edge of the
   * frame read this rather than assuming ASPECT.
   */
  aspect = ASPECT;

  private frameFns: FrameFn[] = [];
  private _hud?: THREE.Scene;
  private _hudCamera?: THREE.OrthographicCamera;
  private orthoHeight: number;
  private running = false;
  private lastWall = 0;
  private resizeObs?: ResizeObserver;
  private readonly fit: 'letterbox' | 'fill';
  private readonly mount: HTMLElement;
  private content?: { halfWidth: number; halfHeight: number };
  /** Distance from camera to target, held fixed while the fov widens to fit. */
  private perspDist = 1;
  /** The fov the demo asked for, before fitting widened it. */
  private authoredFov = 40;

  constructor(opts: StageOptions = {}) {
    const {
      camera = 'persp',
      position = [0, 2.5, 7],
      target = [0, 0, 0],
      orthoHeight = 3,
      fov = 40,
      lights = true,
      controls = true,
      background = BACKGROUND,
      fit = 'letterbox',
      mount = document.body,
      content,
    } = opts;

    this.orthoHeight = orthoHeight;
    this.fit = fit;
    this.mount = mount;
    // Without an explicit content box, keep what the demo authored: an ortho
    // demo's own half-height, or the vertical extent its fov gives at the
    // target. Either way 16:9 reproduces the letterboxed framing exactly, and
    // anything narrower widens rather than crops.
    this.content = content;
    this.scene.background = new THREE.Color(background);

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'stage';
    if (fit === 'fill') {
      // Block layout inside the mount, rather than the absolutely positioned
      // box the letterbox needs. `display: block` kills the inline-element
      // descender gap that otherwise makes the page scroll by four pixels.
      Object.assign(this.canvas.style, { display: 'block', width: '100%', height: '100%' });
    }
    mount.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      // Required so we can pull pixels out with toBlob() after the fact.
      preserveDrawingBuffer: true,
    });
    this.renderer.setClearColor(background, 1);
    // Flat diagrams: palette and CIE colours drawn exactly, not through a filmic curve.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    if (camera === 'ortho') {
      const h = orthoHeight;
      this.camera = new THREE.OrthographicCamera(-h * ASPECT, h * ASPECT, h, -h, -1000, 1000);
      this.camera.position.set(...(opts.position ?? [0, 0, 10]));
    } else {
      this.camera = new THREE.PerspectiveCamera(fov, ASPECT, 0.01, 2000);
      this.camera.position.set(...position);
      this.authoredFov = fov;
    }
    this.camera.lookAt(...target);
    this.perspDist = Math.max(this.camera.position.distanceTo(new THREE.Vector3(...target)), 1e-3);

    if (controls) {
      this.controls = new OrbitControls(this.camera, this.canvas);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.target.set(...target);
      this.controls.update();
    }

    if (lights) darkRig(this.scene);

    // Line2 converts pixel widths to clip space through this resolution. Since
    // the stage is always 16:9, pinning it to the export size means a width of
    // 4 always covers the same fraction of the frame — the same weight in a
    // small preview window, a maximised one, and the rendered movie.
    setLineResolution(EXPORT_W, EXPORT_H);

    // ?t=<seconds> freezes the demo at one instant. Headless screenshots cannot
    // reliably advance the animation on their own, so without this, checking
    // what a demo looks like at t = 6 means editing the source and putting it
    // back afterwards.
    const frozen = new URLSearchParams(location.search).get('t');
    if (frozen !== null && Number.isFinite(Number(frozen))) {
      this.t = Number(frozen);
      this.speed = 0;
    }

    this.resize();
    // Handy from the devtools console: __stage.t = 3, __stage.camera.position, …
    (window as any).__stage = this;
    window.addEventListener('resize', () => this.resize());
    this.resizeObs = new ResizeObserver(() => this.resize());
    // In fill mode the canvas tracks its own container, which can change size
    // without the window doing anything — a control panel opening, say.
    this.resizeObs.observe(fit === 'fill' ? mount : document.body);
  }

  /** Register a per-frame callback. Called with (t, dt) in seconds. */
  frame(fn: FrameFn): this {
    this.frameFns.push(fn);
    return this;
  }

  /** Shorthand for scene.add. */
  add(...objs: THREE.Object3D[]): this {
    this.scene.add(...objs);
    return this;
  }

  /**
   * Fit the 16:9 stage inside the window, letterboxed. The drawing buffer
   * matches the CSS box times devicePixelRatio, so the preview is crisp.
   */
  private resize(): void {
    if (this.fit === 'fill') return this.resizeFill();
    const pad = 0;
    const availW = window.innerWidth - pad;
    const availH = window.innerHeight - pad;
    let w = availW;
    let h = w / ASPECT;
    if (h > availH) {
      h = availH;
      w = h * ASPECT;
    }
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.style.left = `${(window.innerWidth - w) / 2}px`;
    this.canvas.style.top = `${(window.innerHeight - h) / 2}px`;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    // Aspect is locked at 16:9, so the camera never needs adjusting on resize.
  }

  /**
   * Fill the mount, at whatever aspect it happens to be, keeping `content` in
   * frame. The camera widens on the axis the window is short of, so a portrait
   * phone sees the whole picture with margin above and below rather than a
   * cropped middle.
   *
   * Line widths are authored against 1080p — a fraction of the frame's height.
   * Handing the line materials `1080 × aspect` by `1080` rather than the real
   * drawing buffer keeps that meaning at every window size and pixel ratio,
   * which is the same contract the letterboxed stage gets by pinning to the
   * export size.
   */
  private resizeFill(): void {
    const w = Math.max(this.mount.clientWidth, 1);
    const h = Math.max(this.mount.clientHeight, 1);
    this.aspect = w / h;

    const box = this.content ?? this.authoredContent();
    // Half-height that keeps the whole content box inside the frame.
    const halfH = Math.max(box.halfHeight, box.halfWidth / this.aspect);

    if (this.camera instanceof THREE.OrthographicCamera) {
      this.camera.left = -halfH * this.aspect;
      this.camera.right = halfH * this.aspect;
      this.camera.top = halfH;
      this.camera.bottom = -halfH;
      this.camera.updateProjectionMatrix();
    } else {
      this.camera.aspect = this.aspect;
      // Widen the fov instead of pulling the camera back, so a scene that has
      // been orbited keeps its viewpoint and only its framing changes.
      this.camera.fov = (2 * Math.atan(halfH / this.perspDist) * 180) / Math.PI;
      this.camera.updateProjectionMatrix();
    }

    if (this._hudCamera) {
      this._hudCamera.left = -this.aspect;
      this._hudCamera.right = this.aspect;
      this._hudCamera.updateProjectionMatrix();
    }

    setLineResolution(EXPORT_H * this.aspect, EXPORT_H);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
  }

  /** The content box a demo gets when it names none: its own 16:9 framing. */
  private authoredContent(): { halfWidth: number; halfHeight: number } {
    const halfHeight =
      this.camera instanceof THREE.OrthographicCamera
        ? this.orthoHeight
        : this.perspDist * Math.tan((this.authoredFov * Math.PI) / 360);
    return { halfWidth: halfHeight * ASPECT, halfHeight };
  }

  /**
   * Change the world box the camera keeps in frame. Fill mode only — a demo
   * whose layout grows when a panel opens calls this and lets the camera catch
   * up, rather than doing its own arithmetic on the aspect.
   */
  setContent(halfWidth: number, halfHeight: number): void {
    this.content = { halfWidth, halfHeight };
    this.resize();
  }

  /**
   * Loop progress in [0, 1], from the `t` handed to a frame callback.
   *
   * `hold` is a stretch at the end of the loop, in seconds, spent parked at 1.
   * A demo that ramps to a final state and cuts straight back shows that state
   * for a single frame — and in an export never quite reaches it, since the
   * last captured frame sits at `duration - 1/fps`. Finishing the ramp early
   * and holding gives the eye time on the result, and makes the final state
   * exactly what the last exported frame contains.
   *
   * Pass no `hold` for the plain cyclic phase (what a returning motion wants).
   */
  progress(t: number, hold = 0): number {
    if (this.duration <= 0) return 0;
    const span = Math.max(this.duration - hold, 1e-6);
    return Math.min(1, (t % this.duration) / span);
  }

  /** Advance the demo to an exact time and redraw. Used by the exporter. */
  setTime(t: number): void {
    const dt = t - this.t;
    this.t = t;
    for (const fn of this.frameFns) fn(t, dt);
    this.render();
  }

  /**
   * A flat overlay drawn on top of the 3D scene, in fixed screen coordinates:
   * y runs −1 (bottom) to +1 (top), x runs ∓16/9. Put readouts and titles here
   * — in a 3D scene, world-space text swings around with the camera and
   * changes size with distance, which is unreadable in a talk.
   *
   * Created on first access, so demos that never use it pay nothing.
   */
  get hud(): THREE.Scene {
    if (!this._hud) {
      this._hud = new THREE.Scene();
      this._hudCamera = new THREE.OrthographicCamera(-this.aspect, this.aspect, 1, -1, -100, 100);
      this._hudCamera.position.z = 10;
    }
    return this._hud;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
    if (this._hud && this._hudCamera) {
      // Draw the overlay without wiping the 3D image underneath it.
      const prevAutoClear = this.renderer.autoClear;
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this._hud, this._hudCamera);
      this.renderer.autoClear = prevAutoClear;
    }
  }

  /** Start the live preview loop. */
  start(): this {
    if (this.running) return this;
    this.running = true;
    this.lastWall = performance.now();
    const tick = () => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      const now = performance.now();
      // Clamp so a stall (tab switch, shader compile) does not jump the demo.
      const wallDt = Math.min((now - this.lastWall) / 1000, 1 / 15);
      this.lastWall = now;

      const dt = wallDt * this.speed;
      this.t += dt;
      if (this.loop && this.duration > 0 && this.t > this.duration) this.t %= this.duration;

      this.controls?.update();
      for (const fn of this.frameFns) fn(this.t, dt);
      this.render();
    };
    requestAnimationFrame(tick);
    return this;
  }

  stop(): void {
    this.running = false;
  }

  /**
   * Temporarily render at full export resolution, run `fn`, then restore.
   * Used by the capture code so exports are 1920×1080 regardless of window size.
   */
  async atExportSize<T>(fn: () => Promise<T>): Promise<T> {
    const size = new THREE.Vector2();
    this.renderer.getSize(size);
    const pr = this.renderer.getPixelRatio();
    const { width, height } = { width: this.canvas.style.width, height: this.canvas.style.height };

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(EXPORT_W, EXPORT_H, false);
    // Letterbox mode pins line widths to the export size already, so this is a
    // no-op there. Fill mode sizes them to the live aspect, and an export is
    // 16:9 regardless — without this a still shot from a portrait window comes
    // back with lines of the wrong weight.
    setLineResolution(EXPORT_W, EXPORT_H);
    try {
      return await fn();
    } finally {
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(size.x, size.y, false);
      if (this.fit === 'fill') setLineResolution(EXPORT_H * this.aspect, EXPORT_H);
      this.canvas.style.width = width;
      this.canvas.style.height = height;
      this.render();
    }
  }

  dispose(): void {
    this.stop();
    this.resizeObs?.disconnect();
    this.controls?.dispose();
    this.renderer.dispose();
  }
}

/** Create and start a stage in one call. */
export function createStage(opts: StageOptions = {}): Stage {
  return new Stage(opts);
}
