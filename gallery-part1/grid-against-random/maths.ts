/**
 * The experiment, as plain numbers (no three.js), so it can be checked from
 * node.
 *
 * What is averaged is a product of one smooth bump per axis over the unit
 * cube, F(x_1 .. x_d) = g(x_1) g(x_2) .. g(x_d), with g scaled to average 1
 * over [0, 1]. So the true average of F is exactly 1 in every dimension, and
 * an estimate's error is |estimate - 1|. The bump is the talk's
 * (demos/curse-of-dimension), moved to the unit interval: off-centre, so no
 * symmetry hands a grid an accidentally exact answer. It is the kindest case
 * there is for a grid: smooth, a product, no edges.
 */

const CENTRE = 3.5 / 6, WIDTH = 2.1 / 6;
const bump = (x: number): number => Math.exp(-(((x - CENTRE) / WIDTH) ** 2) / 2);

function simpson(f: (x: number) => number, n = 2000): number {
  let s = f(0) + f(1);
  for (let i = 1; i < n; i++) s += f(i / n) * (i % 2 ? 4 : 2);
  return s / (3 * n);
}
const MEAN = simpson(bump);
/** One factor: averages 1 over [0, 1]. */
export const g = (x: number): number => bump(x) / MEAN;
/** The largest value g takes. */
export const G_MAX = g(CENTRE);
/** The average of g squared, which sets how much random estimates scatter. */
const G2 = simpson((x) => g(x) * g(x));

/** The grid of m points per axis (cell midpoints) averages g to this, on one axis. */
export function midpointMean(m: number): number {
  let s = 0;
  for (let i = 0; i < m; i++) s += g((i + 0.5) / m);
  return s / m;
}

/**
 * The m^d-point grid's estimate of the average of F. Exactly the grid sum:
 * F is a product, so the sum over the grid is the product of the sums along
 * each axis. Only the arithmetic is short-cut, not the answer.
 */
export const gridEstimate = (d: number, m: number): number => midpointMean(m) ** d;

/** The most points per axis that `n` samples buy in d dimensions. */
export function perAxis(d: number, n: number): number {
  let m = Math.max(1, Math.floor(n ** (1 / d)));
  while ((m + 1) ** d <= n) m++;
  while (m > 1 && m ** d > n) m--;
  return m;
}

/** The typical (root mean square) error of n random samples: sigma / sqrt(n), exactly. */
export const typicalError = (d: number, n: number): number => Math.sqrt((G2 ** d - 1) / n);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Throw n random points in the d-cube and average F over them. The first two
 * coordinates of every point are written to `xy` (two numbers apiece), which
 * is the points' shadow on those two axes.
 */
export function throwRandom(d: number, n: number, seed: number, xy: Float32Array): number {
  const rng = mulberry32(seed);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = rng(), y = rng();
    let p = g(x) * g(y);
    for (let j = 2; j < d; j++) p *= g(rng());
    sum += p;
    xy[2 * i] = x;
    xy[2 * i + 1] = y;
  }
  return sum / n;
}
