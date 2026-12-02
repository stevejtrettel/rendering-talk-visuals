/**
 * Several pictures on one page: a row of chips picks the picture, each
 * picture owns a group in the scene, a per-frame function, and its own
 * controls in the bar (shown only while it is up). Pictures are built the
 * first time they are chosen.
 */

import * as THREE from 'three';
import { FULL, type Box, type Page } from './plate';
import { chips, sep, stepper } from './house';

export interface Mode {
  group: THREE.Group;
  /** Controls this picture adds to the bar. */
  controls?: HTMLElement[];
  /** Called every frame while the picture is up. */
  frame?(dt: number, t: number): void;
  enter?(): void;
  leave?(): void;
  /** The caption under the title while this picture is up. */
  caption?: string;
  /** The part of the world it needs (default: the clip's whole frame). */
  content?: Box;
}

export interface ModeSpec<K extends string> {
  key: K;
  label: string;
  build(page: Page, bar: HTMLElement): Mode;
}

export function modePage<K extends string>(page: Page, specs: ModeSpec<K>[], initial: K, opts: { defaultCaption: string; onSwitch?: (k: K) => void; picker?: 'chips' | 'stepper' }) {
  const built = new Map<K, Mode>();
  let current: K | null = null;
  // The picker first, then a slot the active picture's own controls go in.
  const picker =
    specs.length < 2
      ? null
      : opts.picker === 'stepper'
        ? (() => {
            const st = stepper(page.bar, {
              min: 0,
              max: specs.length - 1,
              value: Math.max(0, specs.findIndex((s) => s.key === initial)),
              format: (i) => `<span style="font-style:normal;font:500 12px/1 'IBM Plex Sans',sans-serif;opacity:.6;margin-right:6px">${i + 1}/${specs.length}</span>${specs[i]!.label}`,
              onChange: (i) => show(specs[i]!.key),
            });
            st.el.querySelector<HTMLElement>('.g-readout')!.style.minWidth = '9.5em';
            return { set: (k: K) => st.set(specs.findIndex((s) => s.key === k)) };
          })()
        : chips(page.bar, specs.map((s) => ({ value: s.key, label: s.label })), initial, (k) => show(k));
  const divider = specs.length > 1 ? sep(page.bar) : null;
  const slot = document.createElement('div');
  slot.className = 'g-group';
  slot.style.gap = '10px';
  slot.style.flexWrap = 'wrap';
  slot.style.justifyContent = 'center';
  page.bar.append(slot);

  function show(k: K): void {
    if (k === current) return;
    if (current) {
      const m = built.get(current)!;
      m.group.visible = false;
      m.leave?.();
      for (const c of m.controls ?? []) c.style.display = 'none';
    }
    current = k;
    let m = built.get(k);
    if (!m) {
      const spec = specs.find((s) => s.key === k)!;
      m = spec.build(page, slot);
      page.stage.add(m.group);
      built.set(k, m);
    }
    m.group.visible = true;
    for (const c of m.controls ?? []) c.style.display = '';
    if (divider) divider.style.display = m.controls?.length ? '' : 'none';
    page.title.caption(m.caption ?? opts.defaultCaption);
    page.setContent(m.content ?? FULL);
    m.enter?.();
    picker?.set(k);
    opts.onSwitch?.(k);
  }
  page.stage.frame((t, dt) => {
    if (current) built.get(current)!.frame?.(dt, t);
  });
  return { show, get current() { return current; }, built };
}

/** The `?view=` query, if it names a picture. */
export function initialFromUrl<K extends string>(keys: readonly K[], fallback: K): K {
  const v = new URLSearchParams(location.search).get('view') as K | null;
  return v && keys.includes(v) ? v : fallback;
}
