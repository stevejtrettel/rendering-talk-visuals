/**
 * The lamps the beam room can be lit by, on the room's spectral grid (NS
 * samples, 380-720 nm). Each is scaled to the luminance of the room's own
 * lamp (SUN), so switching lamps changes the colour of the light, not how
 * much of it there is.
 *
 * The light transport is linear and wavelength by wavelength (no
 * fluorescence), and the tracing's random paths do not depend on the
 * photons' spectra, so the room under any lamp S is exactly the traced room
 * with every wavelength scaled by S / SUN. The bake uses that for the
 * irradiance; the fluence image is integrated over wavelength before it is
 * stored, so it is traced once per lamp (same seed, same paths).
 */
import { NS, nmAt, SUN, planck, toXYZ } from '../../src/beamscene';

export const LAMPS = ['sun', 'bulb', 'led', 'neon'] as const;
export type LampName = (typeof LAMPS)[number];

/** Neon's strong visible lines, nm, with approximate relative heights (beam-spectrum's table). */
export const NEON_LINES: [number, number][] = [
  [585.2, 0.55], [588.2, 0.3], [594.5, 0.5], [597.6, 0.2], [603.0, 0.22], [607.4, 0.4],
  [609.6, 0.35], [614.3, 0.55], [616.4, 0.25], [621.7, 0.3], [626.6, 0.4], [633.4, 0.5],
  [638.3, 0.55], [640.2, 1.0], [650.7, 0.65], [659.9, 0.35], [667.8, 0.3], [671.7, 0.2],
  [692.9, 0.4], [703.2, 0.5],
];
const peakNorm = (s: Float64Array) => {
  const m = Math.max(...s);
  return s.map((x) => x / m);
};
const onGrid = (f: (nm: number) => number) => Float64Array.from({ length: NS }, (_, i) => f(nmAt(i)));
const Y_SUN = toXYZ(SUN)[1];
const sameY = (s: Float64Array) => {
  const k = Y_SUN / toXYZ(s)[1];
  return s.map((x) => x * k);
};

const raw: Record<LampName, Float64Array> = {
  sun: Float64Array.from(SUN),
  bulb: peakNorm(onGrid((nm) => planck(nm, 2700))),
  led: onGrid((nm) => Math.exp(-(((nm - 450) / 11) ** 2) / 2) + 0.62 * Math.exp(-(((nm - 565) / 48) ** 2) / 2)),
  // Lines are spikes; on a 10 nm grid each lands, whole, in its nearest sample.
  neon: (() => {
    const s = new Float64Array(NS);
    const step = nmAt(1) - nmAt(0);
    for (const [nm, h] of NEON_LINES) s[Math.round((nm - nmAt(0)) / step)]! += h;
    return s;
  })(),
};
/** Each lamp's spectrum on the room's grid, at the room lamp's luminance. */
export const LAMP_SPECTRUM: Record<LampName, Float64Array> = Object.fromEntries(
  LAMPS.map((n) => [n, n === 'sun' ? raw.sun : sameY(raw[n])]),
) as Record<LampName, Float64Array>;
