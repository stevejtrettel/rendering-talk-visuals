/**
 * Runs a talk clip (demos/<name>/main.ts, wrapped in clips/ as build(env))
 * inside one picture of the gallery page, without rewriting it.
 *
 * The clip asks for a stage and a lil-gui panel as it always did; it gets a
 * stand-in for each. The stand-in stage adds into this picture's group, keeps
 * the clip's own clock (so its timeline ramps still play, which is what opens
 * the page animating), and for the 3D clips brings its own perspective camera,
 * lights and orbit control. The stand-in panel draws nothing: it records each
 * parameter the clip registers, so the page's own pill-bar controls can set it
 * and fire the clip's onChange, exactly as the panel would have.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { darkRig } from '@/style';
import { setLineResolution } from '@/lines';
import { CAM_POS, CAM_TARGET } from '@/field2d';
import { Text } from 'troika-three-text';
import type { Page, Box } from '../_shell/plate';

/** Phones held upright: the views take a portrait arrangement. */
export const isTall = (): boolean => window.innerHeight > window.innerWidth * 1.1;

/**
 * A clip's portrait arrangement. apply(true) moves its pieces into the tall
 * layout (it may scale groups non-uniformly to draw a plot taller and
 * narrower), apply(false) puts them back exactly. While tall, every label in
 * the clip is counter-scaled against its ancestors' scale, so text stays
 * upright and round, and magnified by `text`.
 */
export interface Portrait {
  content: Box;
  text?: number;
  apply(tall: boolean): void;
}

interface Controller {
  obj: Record<string, unknown>;
  key: string;
  change: ((v: unknown) => void)[];
  finish: ((v: unknown) => void)[];
}

export interface ClipEnv {
  createStage(opts?: { camera?: 'ortho' | 'persp'; position?: number[]; orthoHeight?: number; fov?: number; lights?: boolean }): any;
  createUI(stage: unknown): any;
  createFieldStage(): any;
  /** Register the clip's portrait arrangement. */
  portrait(p: Portrait): void;
}

export interface Clip {
  group: THREE.Group;
  /** The part of the world the clip frames (ortho clips). */
  content: Box;
  /** The part of the world framed on a tall screen, when the clip has a portrait arrangement. */
  readonly tallContent: Box | null;
  /** Set one of the clip's parameters, as its panel would. */
  set(key: string, value: unknown, finish?: boolean): void;
  get(key: string): unknown;
  /** Restart the clip's clock (its ramps play again from the top). */
  restart(): void;
  enter(): void;
  leave(): void;
  frame(dt: number): void;
}

const ASPECT = 16 / 9;
/** How much farther a 3D clip's camera stands on a tall screen. */
const PERSP_TALL = 2.15;

export function runClip(page: Page, build: (env: ClipEnv) => void): Clip {
  const group = new THREE.Group();
  const hud = new THREE.Group();
  const frames: ((t: number, dt: number) => void)[] = [];
  const controllers = new Map<string, Controller>();
  let persp: THREE.PerspectiveCamera | null = null;
  let orbit: OrbitControls | null = null;
  let orthoH = 3;
  let center: [number, number] = [0, 0];

  const fake: any = {
    scene: group,
    hud,
    duration: 8,
    loop: true,
    captureEnd: undefined,
    speed: 1,
    t: 0,
    get canvas() { return page.stage.canvas; },
    get renderer() { return page.stage.renderer; },
    get camera() { return persp ?? page.stage.camera; },
    get controls() { return orbit ?? undefined; },
    add(...o: THREE.Object3D[]) { group.add(...o); return fake; },
    frame(fn: (t: number, dt: number) => void) { frames.push(fn); return fake; },
    progress(t: number, hold = 0) {
      if (fake.duration <= 0) return 0;
      const span = Math.max(fake.duration - hold, 1e-6);
      return Math.min(1, (t % fake.duration) / span);
    },
    start() { return fake; },
  };

  let portrait: Portrait | null = null;
  const env: ClipEnv = {
    portrait(p) { portrait = p; },
    createStage(opts = {}) {
      if (opts.camera === 'persp') throw new Error('perspective clips use createFieldStage');
      orthoH = opts.orthoHeight ?? 3;
      center = [opts.position?.[0] ?? 0, opts.position?.[1] ?? 0];
      return fake;
    },
    createFieldStage() {
      persp = new THREE.PerspectiveCamera(38, ASPECT, 0.01, 2000);
      persp.position.set(...CAM_POS);
      persp.lookAt(...CAM_TARGET);
      group.add(darkRig(new THREE.Scene()));
      fake.duration = 14;
      return fake;
    },
    createUI() {
      const ctl = (obj: Record<string, unknown>, key: string) => {
        const c: Controller = { obj, key, change: [], finish: [] };
        controllers.set(key, c);
        const chain: any = {
          name: () => chain,
          onChange: (fn: (v: unknown) => void) => (c.change.push(fn), chain),
          onFinishChange: (fn: (v: unknown) => void) => (c.finish.push(fn), chain),
          listen: () => chain,
          step: () => chain,
        };
        return chain;
      };
      const folder: any = { add: ctl, addFolder: () => folder, close: () => folder, open: () => folder };
      return { gui: folder, params: folder, toast() {} };
    },
  };
  build(env);

  // Portrait: arrange now, and again whenever the window turns.
  let tall = isTall();
  const texts = (on: boolean) => {
    group.traverse((o) => {
      if (!(o instanceof Text)) return;
      if (!on) { o.scale.set(1, 1, 1); return; }
      let sx = 1, sy = 1;
      for (let p = o.parent; p && p !== group.parent; p = p.parent) { sx *= p.scale.x; sy *= p.scale.y; }
      const k = portrait!.text ?? 1;
      const turned = Math.abs(Math.sin(o.rotation.z)) > 0.5;
      o.scale.set(k / (turned ? sy : sx), k / (turned ? sx : sy), 1);
    });
  };
  if (portrait && tall) { portrait.apply(true); texts(true); }
  window.addEventListener('resize', () => {
    const t = isTall();
    if (t === tall) return;
    tall = t;
    if (portrait) { portrait.apply(t); texts(t); }
    if (persp && orbit) {
      // Back the camera off on a tall screen, so the plate fits the narrow width.
      const f = t ? PERSP_TALL : 1 / PERSP_TALL;
      persp.position.sub(orbit.target).multiplyScalar(f).add(orbit.target);
      orbit.update();
    }
    if (!t) { hud.scale.set(1, 1, 1); hud.position.set(0, 0, 0); }
  });

  // A 3D clip's camera: the clip's view, a slow drift until the visitor takes hold.
  let drifting = !new URLSearchParams(location.search).has('still');
  let azimuth = 0;
  if (persp) {
    if (tall) persp.position.sub(new THREE.Vector3(...CAM_TARGET)).multiplyScalar(PERSP_TALL).add(new THREE.Vector3(...CAM_TARGET));
    orbit = new OrbitControls(persp, page.stage.canvas);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.target.set(...CAM_TARGET);
    orbit.enablePan = false;
    orbit.enabled = false;
    orbit.addEventListener('start', () => (drifting = false));
    orbit.update();
    // darkRig was given a throwaway scene; the lights it made are in the group already.
    azimuth = Math.atan2(persp.position.z - CAM_TARGET[2], persp.position.x - CAM_TARGET[0]);
  }
  hud.visible = false;
  page.stage.hud.add(hud);
  const realCamera = page.stage.camera;

  return {
    group,
    get tallContent() { return portrait ? portrait.content : null; },
    content: { x0: center[0] - orthoH * ASPECT, x1: center[0] + orthoH * ASPECT, y0: center[1] - orthoH, y1: center[1] + orthoH },
    set(key, value, finish = true) {
      const c = controllers.get(key);
      if (!c) return;
      c.obj[key] = value;
      for (const f of c.change) f(value);
      if (finish) for (const f of c.finish) f(value);
    },
    get(key) {
      const c = controllers.get(key);
      return c ? c.obj[key] : undefined;
    },
    restart() { fake.t = 0; },
    enter() {
      hud.visible = true;
      if (persp) {
        (page.stage as any).camera = persp;
        orbit!.enabled = true;
      }
    },
    leave() {
      hud.visible = false;
      if (persp) {
        (page.stage as any).camera = realCamera;
        orbit!.enabled = false;
      }
    },
    frame(dt) {
      fake.t += dt * fake.speed;
      if (fake.loop && fake.duration > 0 && fake.t > fake.duration) fake.t %= fake.duration;
      if (persp && orbit) {
        if (drifting) {
          azimuth += dt * 0.05;
          const off = persp.position.clone().sub(orbit.target);
          const r = Math.hypot(off.x, off.z);
          persp.position.set(orbit.target.x + r * Math.cos(azimuth), orbit.target.y + off.y, orbit.target.z + r * Math.sin(azimuth));
          persp.lookAt(orbit.target);
        }
        orbit.update();
      }
      for (const fn of frames) fn(fake.t, dt);
      if (tall && portrait) texts(true);
      if (tall && hud.children.length) {
        // The overlay's camera is 16:9 stretched over the window; on a tall
        // screen undo the stretch, and keep it between the top and the bar.
        const W = window.innerWidth;
        const H = window.innerHeight;
        const top = 12;
        const barTop = page.bar.getBoundingClientRect().top;
        const bottom = (barTop > 0 ? barTop : H - 70) - 8;
        const k = (bottom - top) / H;
        const sx = (k * ASPECT * H) / W;
        hud.scale.set(sx, k, 1);
        hud.position.set(-ASPECT + sx * ASPECT, 1 - (2 * top) / H - k, 0);
      }
      // Line weights as the clip had them: its frame was 1080 lines tall.
      const cam = page.stage.camera as any;
      const w = page.stage.canvas.clientWidth || 16;
      const h = page.stage.canvas.clientHeight || 9;
      if (cam.isOrthographicCamera) {
        const resH = (1080 * (cam.top - cam.bottom)) / (2 * orthoH);
        setLineResolution((resH * w) / h, resH);
      } else setLineResolution((1080 * w) / h, 1080);
    },
  };
}

/** Place an object at (x, y) as seen from outside a parent scaled by (sx, sy). */
export function at(o: THREE.Object3D, x: number, y: number, sx = 1, sy = 1): void {
  o.position.set(x / sx, y / sy, o.position.z);
}
