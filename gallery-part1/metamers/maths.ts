/**
 * Pulling a reflectance curve without changing its color: the arithmetic,
 * with no drawing, so it can be checked from node.
 *
 * Under a lamp the eye takes three weighted sums of a reflectance (see
 * _shell/spectra.ts); the weights depend on the lamp. A change to the
 * reflectance that leaves all three sums alone is invisible under that lamp. Here every pull on the curve is turned
 * into such a change before it is applied: the bump the hand asks for, minus
 * its parts along the three sums. The result is scaled so the curve passes
 * through the hand at the wavelength it was grabbed, and scaled back if that
 * would take any part of the curve outside what a surface can do (between
 * LOW and 1). It is never clipped: clipping would change the three sums.
 */

import { NS, wavelength, zeros, sample, orthonormalise, projectOut, functionals, DAYLIGHT, FLUORESCENT, type Spectrum } from '../_shell/spectra';

export const LOW = 0.01;
/** How wide a pull is, in nanometres (standard deviation of the bump). */
export const REACH = 16;

/** The three sums the eye takes under a lamp, made orthonormal: what must not change. */
export const seenUnder = (lamp: Spectrum): Spectrum[] => orthonormalise(functionals(lamp));

// ── lamps ────────────────────────────────────────────────────────────────────
const peak = (s: Spectrum): Spectrum => {
  let m = 0;
  for (const v of s) m = Math.max(m, v);
  for (let k = 0; k <= NS; k++) s[k] = s[k]! / m;
  return s;
};
const planck = (nm: number, T: number) => {
  const l = nm * 1e-9;
  return 3.7418e-16 / (l ** 5 * (Math.exp(1.4388e-2 / (l * T)) - 1));
};
const gauss = (nm: number, c: number, w: number) => Math.exp(-0.5 * ((nm - c) / w) ** 2);
/** Each lamp's spectrum, with its peak at 1. Daylight and fluorescent are the talk's own. */
export const LAMPS = {
  daylight: DAYLIGHT,
  incandescent: peak(sample((nm) => planck(nm, 2856))),
  fluorescent: FLUORESCENT,
  // A white LED: a narrow blue emitter and the broad glow of its phosphor.
  LED: peak(sample((nm) => 0.9 * gauss(nm, 452, 10) + 0.72 * gauss(nm, 575, 52))),
} as const;
export type LampName = keyof typeof LAMPS;

/** A smooth curve through evenly spaced control values (monotone cubic, so it never overshoots). */
export function through(ctrl: readonly number[]): Spectrum {
  const n = ctrl.length;
  const h = 1 / (n - 1);
  const d = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) d[i] = (ctrl[i + 1]! - ctrl[i]!) / h;
  const m = new Array<number>(n);
  m[0] = d[0]!;
  m[n - 1] = d[n - 2]!;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1]! * d[i]! <= 0 ? 0 : (2 * d[i - 1]! * d[i]!) / (d[i - 1]! + d[i]!);
  const out = zeros();
  for (let k = 0; k <= NS; k++) {
    const u = k / NS;
    const i = Math.min(n - 2, Math.floor(u / h));
    const t = (u - i * h) / h;
    const t2 = t * t, t3 = t2 * t;
    out[k] = (2 * t3 - 3 * t2 + 1) * ctrl[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * ctrl[i + 1]! + (t3 - t2) * h * m[i + 1]!;
  }
  return out;
}

/** The invisible change nearest to a bump at wavelength `nm`: the bump less its visible parts. */
export function invisibleBump(nm: number, seen: Spectrum[]): Spectrum {
  const b = zeros();
  for (let k = 0; k <= NS; k++) b[k] = Math.exp(-0.5 * ((wavelength(k) - nm) / REACH) ** 2);
  return projectOut(b, seen);
}

/**
 * Pull the curve `from` so that it passes through `height` at wavelength
 * `nm`, by an invisible change only. Returns the new curve; `from` is not
 * changed. The pull stops short where going further would leave [LOW, 1].
 */
export function pull(from: Spectrum, nm: number, height: number, seen: Spectrum[]): Spectrum {
  const p = invisibleBump(nm, seen);
  const k0 = Math.round(((nm - wavelength(0)) / (wavelength(NS) - wavelength(0))) * NS);
  const at = p[k0]!;
  if (Math.abs(at) < 1e-3) return Float32Array.from(from);
  let s = (height - from[k0]!) / at;
  // The furthest the curve can go this way and stay a reflectance.
  let room = Infinity;
  for (let k = 0; k <= NS; k++) {
    const step = s * p[k]!;
    if (step > 1e-9) room = Math.min(room, (1 - from[k]!) / step);
    else if (step < -1e-9) room = Math.min(room, (LOW - from[k]!) / step);
  }
  s *= Math.max(0, Math.min(1, room));
  const out = zeros();
  for (let k = 0; k <= NS; k++) out[k] = from[k]! + s * p[k]!;
  return out;
}

/**
 * The metamer `now` of `base`, made exact for a lamp: whatever part of the
 * change from `base` that lamp can see is removed (rounding lets a little in;
 * changing the lamp lets in a lot), and the change is then shrunk, not
 * clipped, until the curve is a reflectance again.
 */
export function tidy(base: Spectrum, now: Spectrum, seen: Spectrum[]): Spectrum {
  const d = zeros();
  for (let k = 0; k <= NS; k++) d[k] = now[k]! - base[k]!;
  projectOut(d, seen);
  let room = 1;
  for (let k = 0; k <= NS; k++) {
    if (d[k]! > 1e-9) room = Math.min(room, (1 - base[k]!) / d[k]!);
    else if (d[k]! < -1e-9) room = Math.min(room, (LOW - base[k]!) / d[k]!);
  }
  room = Math.max(0, room);
  const out = zeros();
  for (let k = 0; k <= NS; k++) out[k] = base[k]! + room * d[k]!;
  return out;
}

/**
 * Reshape a surface freely: move the curve to `height` at wavelength `nm`
 * with a broad bump, kept inside what a surface can do. This changes its
 * color; it is how the starting surface is drawn.
 */
export function shape(from: Spectrum, nm: number, height: number): Spectrum {
  const k0 = Math.round(((nm - wavelength(0)) / (wavelength(NS) - wavelength(0))) * NS);
  const s = height - from[k0]!;
  const out = zeros();
  for (let k = 0; k <= NS; k++) out[k] = Math.min(1, Math.max(LOW, from[k]! + s * Math.exp(-0.5 * ((wavelength(k) - nm) / (1.6 * REACH)) ** 2)));
  return out;
}
