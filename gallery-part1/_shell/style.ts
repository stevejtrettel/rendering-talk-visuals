/**
 * The talk's palette, re-inked for the site (gallery builds only).
 *
 * The build aliases src/style.ts to this file, so every shared module in src/
 * (lines, labels, the beam room) draws in these colours without being edited.
 * Same names, same roles; the paper look swaps the black void for the site's
 * paper, the bone ink for the site's ink, and the mineral hues for OKLCH inks
 * at chroma ~0.15-0.19 that hold up on a light ground. "Deep" variants recede
 * toward the page, so on paper they are tints, not shades.
 *
 * `?look=dark` keeps the talk's own palette on the site's dark ground.
 */

import * as THREE from 'three';

export type Look = 'paper' | 'dark';
export const LOOK: Look = new URLSearchParams(location.search).get('look') === 'dark' ? 'dark' : 'paper';
export const PAPER = LOOK === 'paper';

/** An OKLCH ink as a 0xRRGGBB number (sRGB, gamut-clamped). */
export function oklch(L: number, Cc: number, h: number): number {
  const hr = (h * Math.PI) / 180;
  const a = Cc * Math.cos(hr);
  const b = Cc * Math.sin(hr);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const enc = (x: number) => {
    x = Math.min(1, Math.max(0, x));
    return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  };
  return (enc(lin[0]!) << 16) | (enc(lin[1]!) << 8) | enc(lin[2]!);
}

/** Scene background: the site's paper, or its dark ground. */
export const BACKGROUND = PAPER ? 0xf7f5f0 : 0x1e1d1b;

const TALK = {
  slate: 0x7c8b96,
  slateDeep: 0x3d4750,
  blue: 0x4c82ad,
  blueDeep: 0x27455f,
  moss: 0x6f8f5c,
  mossDeep: 0x40563a,
  ochre: 0xd4a63f,
  ochreDeep: 0x8a6a22,
  rust: 0xb2543a,
  rustDeep: 0x6f3123,
  bone: 0xd9d1c2,
  ash: 0x9a9287,
};

const SITE = {
  // Scaffolding: axes, ticks, frames.
  slate: oklch(0.6, 0.025, 250),
  slateDeep: oklch(0.84, 0.012, 80),
  // Cold accent: incoming rays, glass, the eye.
  blue: oklch(0.5, 0.15, 252),
  blueDeep: oklch(0.82, 0.06, 252),
  // Surfaces.
  moss: oklch(0.57, 0.14, 140),
  mossDeep: oklch(0.83, 0.07, 140),
  // Light itself.
  ochre: oklch(0.68, 0.17, 68),
  ochreDeep: oklch(0.8, 0.1, 75),
  // The hot accent.
  rust: oklch(0.56, 0.18, 33),
  rustDeep: oklch(0.8, 0.08, 33),
  // Ink and secondary ink (the site's own).
  bone: 0x2c2c2c,
  ash: 0x6b6b6b,
};

export const C = PAPER ? SITE : TALK;
export type ColorName = keyof typeof C;

/**
 * Ink for marks drawn *inside* the lit room. The room is light in a dark
 * space, so whatever sits on it needs the talk's light ink on either look.
 */
export const ROOM_INK = 0xf2eee6;

export const CYCLE = [C.blue, C.ochre, C.moss, C.rust, C.slate] as const;
export function cycle(i: number): number {
  return CYCLE[((i % CYCLE.length) + CYCLE.length) % CYCLE.length]!;
}
export function mix(a: number, b: number, t: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}
export function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}
export function ramp(t: number): number {
  const stops = [C.blueDeep, C.blue, C.moss, C.ochre, C.rust];
  const x = Math.min(Math.max(t, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2);
  return mix(stops[i]!, stops[i + 1]!, x - i);
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

/** Matte lit surface. The default for solid geometry. */
export function matte(
  color: number,
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.0, ...extra });
}

/** Slightly glossy — for spheres and anything that should read as a solid body. */
export function glossy(
  color: number,
  extra: THREE.MeshPhysicalMaterialParameters = {},
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.35,
    metalness: 0.0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.3,
    ...extra,
  });
}

/**
 * Unlit flat colour. Use for anything that must hold an exact palette value
 * regardless of lighting — graphs, axes, bars, 2D diagram elements.
 */
export function flat(
  color: number,
  extra: THREE.MeshBasicMaterialParameters = {},
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, ...extra });
}

/** Self-luminous. Light sources, emitters, the "hot" object in a scene. */
export function glow(color: number, intensity = 1.6): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 1,
  });
}

/**
 * Translucent surface — for the 2D-function case where bars accumulate
 * visibly underneath the graph.
 */
export function glass(color: number, opacity = 0.32): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.2,
    metalness: 0,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Lighting
// ---------------------------------------------------------------------------

/**
 * A dark-room three-point rig: key, cool fill, warm rim. Tuned for coloured
 * objects floating in black — enough fill that shadowed sides keep their hue
 * instead of crushing to pure black, and a rim that separates silhouettes
 * from the background.
 */
export function darkRig(scene: THREE.Scene, intensity = 1): THREE.Group {
  const g = new THREE.Group();

  const key = new THREE.DirectionalLight(0xfff4e2, 2.1 * intensity);
  key.position.set(4, 6, 5);
  g.add(key);

  const fill = new THREE.DirectionalLight(0x9fc0dd, 0.55 * intensity);
  fill.position.set(-5, 1, 2);
  g.add(fill);

  const rim = new THREE.DirectionalLight(0xffd9a0, 0.8 * intensity);
  rim.position.set(-2, 3, -6);
  g.add(rim);

  // Keeps unlit faces sitting in their own colour family rather than going flat black.
  g.add(new THREE.AmbientLight(0x40484f, 0.9 * intensity));

  scene.add(g);
  return g;
}
