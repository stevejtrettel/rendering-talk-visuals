/**
 * The slim bake for the gallery: the room's equilibrium only, under each lamp.
 *
 * The talk's public/beamroom.bin holds every bounce term and T(L) as well
 * (7.4 MB); the gallery pages need only the irradiance on the walls and the
 * summed fluence image. Format "BEQ1": six Uint32 (magic, GW, GH, bins, NS,
 * lamps), the irradiance under SUN as Float32 (bins x NS), then for each lamp
 * in LAMPS order the equilibrium fluence (XYZ per cell) as IEEE half floats.
 */
import { SUN, NS, binLength } from '../../src/beamscene';
import { GW, GH, GRID_SIZE, traceRoom } from '../../src/beamtrace';
import { LAMPS, LAMP_SPECTRUM } from './lamps';

export const MAGIC_EQ = 0x31514542; // "BEQ1"
/** Fluence values are ~1e-7..0.06; stored times 2^14 so they sit in half precision's normal range. */
const HALF_SCALE = 16384;

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
export function toHalf(x: number): number {
  f32[0] = x;
  const b = u32[0]!;
  const sign = (b >>> 16) & 0x8000;
  let e = ((b >>> 23) & 0xff) - 127 + 15;
  const m = b & 0x7fffff;
  if (e <= 0) return sign; // tiny: flush to zero
  if (e >= 31) return sign | 0x7c00;
  return sign | (e << 10) | (m >>> 13);
}
export function fromHalf(h: number): number {
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x3ff;
  const s = h & 0x8000 ? -1 : 1;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

export interface Eq {
  E: Float64Array;
  fluence: Record<string, Float64Array>;
}

/** Trace the room once per lamp (SUN swapped in place; same seed, same paths) and sum the terms. */
export function traceEq(): Eq {
  const keep = Float64Array.from(SUN);
  const fluence: Record<string, Float64Array> = {};
  let E: Float64Array = new Float64Array(0);
  try {
    for (const name of LAMPS) {
      SUN.set(LAMP_SPECTRUM[name]);
      const t = traceRoom();
      if (name === 'sun') E = t.E;
      const F = new Float64Array(GRID_SIZE);
      for (const g of t.FLUENCE_N) for (let i = 0; i < GRID_SIZE; i++) F[i]! += g[i]!;
      fluence[name] = F;
    }
  } finally {
    SUN.set(keep);
  }
  return { E, fluence };
}

const head = () => [MAGIC_EQ, GW, GH, binLength.length, NS, LAMPS.length];

export function packEq(eq: Eq): ArrayBuffer {
  const h = head();
  const nE = eq.E.length;
  const buf = new ArrayBuffer(4 * h.length + 4 * nE + 2 * GRID_SIZE * LAMPS.length);
  new Uint32Array(buf, 0, h.length).set(h);
  new Float32Array(buf, 4 * h.length, nE).set(eq.E);
  let o = 4 * h.length + 4 * nE;
  for (const name of LAMPS) {
    const u = new Uint16Array(buf, o, GRID_SIZE);
    const F = eq.fluence[name]!;
    for (let i = 0; i < GRID_SIZE; i++) u[i] = toHalf(F[i]! * HALF_SCALE);
    o += 2 * GRID_SIZE;
  }
  return buf;
}

export function unpackEq(buf: ArrayBuffer): Eq | null {
  const h = head();
  if (buf.byteLength < 4 * h.length) return null;
  const got = new Uint32Array(buf, 0, h.length);
  if (h.some((x, i) => got[i] !== x)) return null;
  const nE = binLength.length * NS;
  const E = Float64Array.from(new Float32Array(buf, 4 * h.length, nE));
  let o = 4 * h.length + 4 * nE;
  const fluence: Record<string, Float64Array> = {};
  for (const name of LAMPS) {
    const u = new Uint16Array(buf, o, GRID_SIZE);
    fluence[name] = Float64Array.from(u, (x) => fromHalf(x) / HALF_SCALE);
    o += 2 * GRID_SIZE;
  }
  return { E, fluence };
}
