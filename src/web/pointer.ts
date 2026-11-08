/**
 * Grabbing things in the scene.
 *
 * This file is the reason the web build exists. A slide cannot be clicked, so
 * the talk's demos animate the one variable a viewer would otherwise have
 * reached for: `radiance-2d` sweeps omega, `path-set` slides p along the floor,
 * `state-space-room` runs a cursor across the array. In every case the loop is
 * doing the visitor's job, and on a page the visitor can do it themselves.
 *
 * ## Picking is in screen pixels, not world units
 *
 * A world-space radius is the wrong test in two ways at once: it is unfair
 * between demos at different scales, and within one demo it shrinks under a
 * perspective camera exactly where the handle is already hardest to hit. A
 * fixed pixel radius means every handle in every demo is as easy to grab as
 * every other, and 24px is about a fingertip.
 *
 * ## The handle keeps its offset
 *
 * Grabbing records the gap between the pointer and the handle and preserves it
 * for the rest of the drag. Snapping the handle to the cursor on mousedown
 * makes a careful adjustment impossible: the thing jumps before it moves.
 */

import * as THREE from 'three';
import type { Stage } from '../stage';

export type Vec3Like = THREE.Vector3 | [number, number, number];

export interface HandleOptions {
  /** Where the handle is now, in world space. Read fresh on every pick. */
  get: () => Vec3Like;
  /** The new world position, while dragging. */
  set: (p: THREE.Vector3) => void;
  /**
   * The plane the drag is confined to. Default is z = 0, which is where every
   * 2D demo in the deck lives.
   */
  plane?: THREE.Plane;
  /** Constrain or snap the dragged point — clamp to a wall, project onto a curve. */
  clamp?: (p: THREE.Vector3) => THREE.Vector3;
  /** Pick radius in CSS pixels. Default 24. */
  pick?: number;
  /** CSS cursor while hovering. Default 'grab' / 'grabbing'. */
  cursor?: string;
  /** Temporarily switch a handle off without removing it. */
  enabled?: () => boolean;
  /** Fired on grab and release, for demos that pause or highlight while dragging. */
  onGrab?: () => void;
  onRelease?: () => void;
}

export interface Handle {
  /** True while the pointer is within the pick radius and nothing else is grabbed. */
  readonly hovered: boolean;
  readonly dragging: boolean;
  remove(): void;
}

export interface Dragger {
  add(opts: HandleOptions): Handle;
  /** True while any handle is being dragged — for demos that hold still then. */
  readonly dragging: boolean;
  /**
   * Where the pointer is on the given plane right now, or null if it has not
   * been over the canvas. For hover-driven demos that have no discrete handles
   * — a cursor reading a texel, say.
   */
  pointerOn(plane?: THREE.Plane): THREE.Vector3 | null;
  dispose(): void;
}

interface Entry extends HandleOptions {
  handle: Handle & { hovered: boolean; dragging: boolean };
  grabOffset: THREE.Vector3;
}

const Z_PLANE = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

export function createDragger(stage: Stage): Dragger {
  const canvas = stage.canvas;
  const entries: Entry[] = [];
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const scratch = new THREE.Vector3();
  const projected = new THREE.Vector3();

  let active: Entry | null = null;
  let pointerInside = false;

  // A drag must not also pan the camera, and on a touch screen it must not
  // scroll the page out from under the picture.
  canvas.style.touchAction = 'none';

  const asVec = (v: Vec3Like): THREE.Vector3 =>
    Array.isArray(v) ? scratch.set(v[0], v[1], v[2]) : scratch.copy(v);

  /** Pointer position in NDC, and the canvas box, from one event. */
  function toNdc(e: PointerEvent): DOMRect {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    return r;
  }

  /** Where the pointer's ray meets a plane, or null if it runs parallel to it. */
  function hitPlane(plane: THREE.Plane, out: THREE.Vector3): THREE.Vector3 | null {
    ray.setFromCamera(ndc, stage.camera);
    return ray.ray.intersectPlane(plane, out);
  }

  /** Distance in CSS pixels from the pointer to a world point. */
  function screenDistance(world: THREE.Vector3, rect: DOMRect): number {
    projected.copy(world).project(stage.camera);
    const dx = ((projected.x - ndc.x) * rect.width) / 2;
    const dy = ((projected.y - ndc.y) * rect.height) / 2;
    return Math.hypot(dx, dy);
  }

  /** The closest enabled handle under the pointer, if any. */
  function pickAt(rect: DOMRect): Entry | null {
    let best: Entry | null = null;
    let bestD = Infinity;
    for (const e of entries) {
      if (e.enabled && !e.enabled()) continue;
      const d = screenDistance(asVec(e.get()), rect);
      if (d <= (e.pick ?? 24) && d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  function paintCursor(hover: Entry | null): void {
    if (active) canvas.style.cursor = active.cursor ?? 'grabbing';
    else canvas.style.cursor = hover ? (hover.cursor ?? 'grab') : '';
  }

  function onPointerDown(e: PointerEvent): void {
    const rect = toNdc(e);
    const hit = pickAt(rect);
    if (!hit) return;

    // Only now does the drag own the gesture — an unpicked press falls through
    // to OrbitControls so a 3D demo can still be orbited from empty space.
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    active = hit;

    const p = hitPlane(hit.plane ?? Z_PLANE, new THREE.Vector3());
    hit.grabOffset.set(0, 0, 0);
    if (p) hit.grabOffset.copy(asVec(hit.get())).sub(p);

    hit.handle.dragging = true;
    if (stage.controls) stage.controls.enabled = false;
    paintCursor(hit);
    hit.onGrab?.();
  }

  function onPointerMove(e: PointerEvent): void {
    pointerInside = true;
    const rect = toNdc(e);

    if (active) {
      const p = hitPlane(active.plane ?? Z_PLANE, new THREE.Vector3());
      if (p) {
        p.add(active.grabOffset);
        active.set(active.clamp ? active.clamp(p) : p);
      }
      return;
    }

    const hover = pickAt(rect);
    for (const en of entries) en.handle.hovered = en === hover;
    paintCursor(hover);
  }

  function endDrag(e: PointerEvent): void {
    if (!active) return;
    canvas.releasePointerCapture?.(e.pointerId);
    active.handle.dragging = false;
    active.onRelease?.();
    active = null;
    if (stage.controls) stage.controls.enabled = true;
    paintCursor(null);
  }

  function onPointerLeave(): void {
    if (active) return;
    pointerInside = false;
    for (const en of entries) en.handle.hovered = false;
    canvas.style.cursor = '';
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', onPointerLeave);

  return {
    add(opts) {
      const handle = { hovered: false, dragging: false, remove: () => {} };
      const entry: Entry = { ...opts, handle, grabOffset: new THREE.Vector3() };
      handle.remove = () => {
        const i = entries.indexOf(entry);
        if (i >= 0) entries.splice(i, 1);
      };
      entries.push(entry);
      return handle;
    },

    get dragging() {
      return active !== null;
    },

    pointerOn(plane = Z_PLANE) {
      if (!pointerInside) return null;
      return hitPlane(plane, new THREE.Vector3());
    },

    dispose() {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      entries.length = 0;
    },
  };
}
