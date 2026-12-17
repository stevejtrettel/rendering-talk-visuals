/**
 * The eye's three cones as weighings of a spectrum, with no drawing, so it can
 * be checked from node.
 *
 * The talk's code carries the standard observer's three curves (X, Y, Z in
 * _shell/spectra.ts), which are a recombination of the cones chosen for
 * convenience. The cones themselves come back by a fixed 3 x 3 matrix (the
 * Hunt-Pointer-Estevez one, the usual choice): long, medium and short.
 *
 * Each cone's curve is scaled to weigh a flat spectrum of height 1 as exactly
 * 1. So the three numbers of any spectrum between 0 and 1 lie between 0 and
 * 1, the space of colors is the unit cube, and white is its far corner.
 */

import { NS, RESP, dot, zeros, type Spectrum } from '../_shell/spectra';

const HPE = [
  [0.38971, 0.68898, -0.07868],
  [-0.22981, 1.1834, 0.04641],
  [0, 0, 1],
] as const;

const ONE = zeros().fill(1);
/** The three cones' weights: long, medium, short. Each sums a flat spectrum of 1 to 1. */
export const CONES: Spectrum[] = HPE.map((row) => {
  const c = zeros();
  for (let k = 0; k <= NS; k++) c[k] = Math.max(0, row[0] * RESP[0]![k]! + row[1] * RESP[1]![k]! + row[2] * RESP[2]![k]!);
  const total = dot(c, ONE);
  for (let k = 0; k <= NS; k++) c[k] = c[k]! / total;
  return c;
});
/** Each cone's largest weight, for drawing its curve to a common height. */
export const CONE_PEAK = CONES.map((c) => c.reduce((m, v) => Math.max(m, v), 0));

export type LMS = [number, number, number];
/** What the three cones make of a spectrum. */
export const weigh = (spec: Spectrum): LMS => [dot(spec, CONES[0]!), dot(spec, CONES[1]!), dot(spec, CONES[2]!)];

/**
 * Where light of a single wavelength points in the space: the direction of
 * (long, medium, short) at sample k, stretched until it meets the cube's
 * wall. Null at the ends of the band, where the eye sees almost nothing and
 * the direction is not worth drawing.
 */
export function pure(k: number): LMS | null {
  const d: LMS = [CONES[0]![k]!, CONES[1]![k]!, CONES[2]![k]!];
  const m = Math.max(d[0], d[1], d[2]);
  if (m < 0.04 * Math.max(...CONE_PEAK)) return null;
  return [d[0] / m, d[1] / m, d[2] / m];
}

/** Light of nearly one wavelength: a narrow bump of the given height. */
export function narrow(nm: number, height: number, wavelengthOf: (k: number) => number, width = 9): Spectrum {
  const s = zeros();
  for (let k = 0; k <= NS; k++) s[k] = height * Math.exp(-0.5 * ((wavelengthOf(k) - nm) / width) ** 2);
  return s;
}
