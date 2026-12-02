/**
 * The sampled visible band, and linear algebra on it.
 *
 * `src/response.ts` holds the observer — the three curves and the step from XYZ
 * to something a screen can show. This file holds the *space they act on*: the
 * band as a finite-dimensional inner product space, so that "the response map
 * is linear", "its kernel is 94-dimensional" and "these two spectra are
 * metameric" stop being sentences and become arithmetic.
 *
 * Split out because `demos/metamerism` had all of it inline and the web build
 * wants the same thing on a curve the visitor draws. That file is Steve's and
 * is left exactly as it is; this is the shared copy, and the two agree on the
 * band, the quadrature and the normaliser because those all come from the same
 * places `room2d` and `response` already defined them.
 *
 * ## The inner product is a quadrature, and that matters
 *
 * Everything here — orthogonality, projection, the kernel — is with respect to
 * the trapezoid rule on 97 samples, not to the L2 of a textbook. That is the
 * honest choice: the demo's claim is that a *sampled* spectrum survives the
 * *sampled* response map unchanged, and that is exactly what a walk orthogonal
 * to the sampled functionals guarantees. A continuum argument would leave a
 * visible residual on screen and the swatch would drift.
 */

import { CMF, bandNormalizer } from '@/response';

/** The band, matching `room2d` so a spectrum can pass between the two. */
export const WL0 = 400;
export const WL1 = 700;
export const NS = 96;
export const D_LAMBDA = (WL1 - WL0) / NS;

/** Wavelength at sample k. */
export const wavelength = (k: number): number => WL0 + ((WL1 - WL0) * k) / NS;

/** The common scale making a flat spectrum of height 1 come out at Y = 1. */
export const K = bandNormalizer(WL0, WL1, NS);

/** A spectrum: NS + 1 samples across the band. */
export type Spectrum = Float32Array;

export const zeros = (): Spectrum => new Float32Array(NS + 1);

/** Sample a function of wavelength onto the band. */
export function sample(f: (nm: number) => number): Spectrum {
  const a = zeros();
  for (let k = 0; k <= NS; k++) a[k] = f(wavelength(k));
  return a;
}

/** Trapezoid weight at sample k, so `dot` is genuinely an inner product. */
export const qw = (k: number): number => (k === 0 || k === NS ? 0.5 : 1) * D_LAMBDA;

export function dot(a: Spectrum, b: Spectrum): number {
  let s = 0;
  for (let k = 0; k <= NS; k++) s += a[k] * b[k] * qw(k);
  return s;
}

export const norm = (a: Spectrum): number => Math.sqrt(Math.max(dot(a, a), 0));

/** Elementwise product — a reflectance under a lamp, or an integrand. */
export function times(a: Spectrum, b: Spectrum, out: Spectrum = zeros()): Spectrum {
  for (let k = 0; k <= NS; k++) out[k] = a[k] * b[k];
  return out;
}

/** `out = a + s·d`, the step a walk along the fibre takes. */
export function axpy(a: Spectrum, s: number, d: Spectrum, out: Spectrum = zeros()): Spectrum {
  for (let k = 0; k <= NS; k++) out[k] = a[k] + s * d[k];
  return out;
}

/** Gram–Schmidt: an orthonormal basis for the span, dropping dependent vectors. */
export function orthonormalise(vectors: Spectrum[]): Spectrum[] {
  const out: Spectrum[] = [];
  for (const v0 of vectors) {
    const v = Float32Array.from(v0);
    for (const b of out) {
      const f = dot(v, b);
      for (let k = 0; k <= NS; k++) v[k] -= f * b[k];
    }
    const n = norm(v);
    if (n < 1e-7) continue;
    for (let k = 0; k <= NS; k++) v[k] /= n;
    out.push(v);
  }
  return out;
}

/** Subtract off the components along an orthonormal set, in place. */
export function projectOut(v: Spectrum, basis: Spectrum[]): Spectrum {
  for (const b of basis) {
    const f = dot(v, b);
    for (let k = 0; k <= NS; k++) v[k] -= f * b[k];
  }
  return v;
}

// ---------------------------------------------------------------------------
// The response map, as three functionals on the band
// ---------------------------------------------------------------------------

/** The observer, sampled. */
export const RESP: readonly Spectrum[] = CMF.map((f) => sample(f));

export type XYZ = [number, number, number];

/** What a spectrum arriving at the eye measures as. */
export function measure(spec: Spectrum): XYZ {
  const out: XYZ = [0, 0, 0];
  for (let c = 0; c < 3; c++) out[c] = dot(spec, RESP[c] as Spectrum) * K;
  return out;
}

/**
 * The three functionals a *reflectance* meets under a given lamp:
 * r ↦ ∫ E(λ) r(λ) cmf_c(λ) dλ. Their common kernel is the fibre.
 */
export function functionals(lamp: Spectrum): Spectrum[] {
  return [0, 1, 2].map((c) => times(lamp, RESP[c] as Spectrum));
}

/** What a reflectance measures as under a lamp. */
export const measureUnder = (lamp: Spectrum, refl: Spectrum): XYZ =>
  measure(times(lamp, refl));

/**
 * Adapt to the illuminant's white point — crude von Kries, straight in XYZ.
 *
 * Without it every fluorescent reading carries the lamp's own cast and the
 * picture becomes about the lamp rather than about the two reflectances. This
 * is the eye settling into a room, and it is a display choice, not part of the
 * measurement — which is why it lives here and not in `measure`.
 */
export function adapt(v: XYZ, white: XYZ): XYZ {
  return [(v[0] / white[0]) * 0.9505, v[1] / white[1], (v[2] / white[2]) * 1.089];
}

// ---------------------------------------------------------------------------
// Lamps
// ---------------------------------------------------------------------------

function planck(nm: number, T: number): number {
  const l = nm * 1e-9;
  return 3.7418e-16 / (l ** 5 * (Math.exp(1.4388e-2 / (l * T)) - 1));
}

/** Peak-normalised, so two lamps can be drawn on one scale. */
function peakNorm(s: Spectrum): Spectrum {
  let m = 0;
  for (const v of s) m = Math.max(m, v);
  if (m > 0) for (let k = 0; k <= NS; k++) s[k] /= m;
  return s;
}

/** The deck's own 5200 K lamp — near flat across the band, so it shows pigment. */
export const DAYLIGHT: Spectrum = peakNorm(sample((nm) => planck(nm, 5200)));

const gauss = (nm: number, c: number, s: number) => Math.exp(-0.5 * ((nm - c) / s) ** 2);

/**
 * A narrow-band fluorescent: mercury lines on a weak continuum. The lines are
 * why it breaks a metameric match — it samples the band at four places and
 * barely anywhere else, so two reflectances agreeing on three smooth averages
 * can disagree completely on what it picks out.
 */
export const FLUORESCENT: Spectrum = peakNorm(
  sample(
    (nm) =>
      0.45 * (0.16 + 0.1 * gauss(nm, 470, 55) + 0.2 * gauss(nm, 600, 60)) +
      1.3 *
        (0.95 * gauss(nm, 436, 6) +
          0.75 * gauss(nm, 546, 6) +
          0.6 * gauss(nm, 578, 7) +
          0.3 * gauss(nm, 405, 6)),
  ),
);

export const LAMPS = { daylight: DAYLIGHT, fluorescent: FLUORESCENT } as const;
export type LampName = keyof typeof LAMPS;
