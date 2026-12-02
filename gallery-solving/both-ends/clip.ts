/**
 * An adapter that lets a talk clip, ported as a function, run as one picture
 * of a page: `add` goes into the picture's group, `frame` callbacks run on the
 * picture's own clock (which wraps at `duration` like the stage's, and can be
 * paused or set), `hud` is a group in world units (the stage's hud is
 * y ∈ [-1, 1]; scaled by the clip's ortho half-height it lands where it was).
 */

import * as THREE from 'three';
import type { Page } from '../_shell/plate';

type FrameFn = (t: number, dt: number) => void;

export interface ClipStage {
  add(...o: THREE.Object3D[]): ClipStage;
  frame(fn: FrameFn): ClipStage;
  duration: number;
  hud: THREE.Group;
  renderer: THREE.WebGLRenderer;
}

export interface ClipUI {
  params: { add(...a: unknown[]): any };
}

/** lil-gui's chainable controller, doing nothing. */
const inert: any = new Proxy(function () {}, { get: () => inert, apply: () => inert });

export function makeClip(page: Page, orthoH: number) {
  const group = new THREE.Group();
  const hud = new THREE.Group();
  hud.scale.setScalar(orthoH);
  hud.visible = false; // its one line is the page's caption instead
  group.add(hud);
  const fns: FrameFn[] = [];
  const clock = { t: 0, speed: 1 };
  const stage: ClipStage = {
    add(...o) {
      group.add(...o);
      return stage;
    },
    frame(fn) {
      fns.push(fn);
      return stage;
    },
    duration: 8,
    hud,
    renderer: page.stage.renderer,
  };
  const ui: ClipUI = { params: { add: () => inert } };
  return {
    group,
    stage,
    ui,
    clock,
    tick(dt: number) {
      const d = dt * clock.speed;
      clock.t += d;
      if (stage.duration > 0 && clock.t > stage.duration) clock.t %= stage.duration;
      for (const fn of fns) fn(clock.t, d);
    },
  };
}
