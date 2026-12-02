// src/response.ts
function lobe(x, mu, s1, s2) {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
}
var xbar = (nm) => 1.056 * lobe(nm, 599.8, 37.9, 31) + 0.362 * lobe(nm, 442, 16, 26.7) - 0.065 * lobe(nm, 501.1, 20.4, 26.2);
var ybar = (nm) => 0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1);
var zbar = (nm) => 1.217 * lobe(nm, 437, 11.8, 36) + 0.681 * lobe(nm, 459, 26, 13.8);
var CMF = [xbar, ybar, zbar];

// src/beamscene.ts
var v = (x, y) => ({ x, y });
var add = (a, b, s = 1) => v(a.x + b.x * s, a.y + b.y * s);
var sub = (a, b) => v(a.x - b.x, a.y - b.y);
var dot = (a, b) => a.x * b.x + a.y * b.y;
var perp = (a) => v(-a.y, a.x);
var unit = (a) => {
  const m = Math.hypot(a.x, a.y) || 1;
  return v(a.x / m, a.y / m);
};
var fromAngle = (deg) => v(Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180));
var reflect = (d, n) => add(d, n, -2 * dot(d, n));
var WL0 = 380;
var WL1 = 720;
var NS = 35;
var nmAt = (i) => WL0 + (WL1 - WL0) * i / (NS - 1);
var spectrum = (f) => Float64Array.from({ length: NS }, (_, i) => f(nmAt(i)));
function planck(nm, T) {
  const l = nm * 1e-9;
  return 1 / (l ** 5 * (Math.exp(0.014388 / (l * T)) - 1));
}
var SUN = (() => {
  const s = spectrum((nm) => planck(nm, 5800));
  const m = Math.max(...s);
  return s.map((x) => x / m);
})();
var WHITE = spectrum(() => 0.75);
var RED = spectrum((nm) => 0.06 + 0.7 / (1 + Math.exp(-(nm - 600) / 12)));
var GREEN = spectrum((nm) => 0.06 + 0.55 * Math.exp(-(((nm - 535) / 38) ** 2)));
var MIRROR_R = 0.95;
var segs = [];
var ROOM_HALF = v(5.25, 2.88);
var ROOM_R = 0.55;
var SOURCE = { center: v(-4.55, 1.75), axis: fromAngle(-24), waist: 0.42, sigma: 4 * Math.PI / 180 };
var BIN = 0.12;
var bins = 0;
function addDiffuse(a, b, albedo, n) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const k = Math.max(1, Math.round(len / BIN));
  for (let i = 0; i < k; i++) {
    const p = add(a, sub(b, a), i / k);
    const q = add(a, sub(b, a), (i + 1) / k);
    segs.push({ a: p, b: q, kind: "diffuse", n, albedo, bin: bins++ });
  }
}
{
  const hx = ROOM_HALF.x - ROOM_R;
  const hy = ROOM_HALF.y - ROOM_R;
  const pts = [];
  const corners = [
    [hx, hy, 0],
    [-hx, hy, 90],
    [-hx, -hy, 180],
    [hx, -hy, 270]
  ];
  for (const [cx, cy, a0] of corners) for (let k = 0; k <= 6; k++) pts.push(add(v(cx, cy), fromAngle(a0 + 90 * k / 6), ROOM_R));
  pts.push(pts[0]);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const mid = add(a, sub(b, a), 0.5);
    const albedo = mid.x < -ROOM_HALF.x + 0.3 ? RED : mid.x > ROOM_HALF.x - 0.3 ? GREEN : WHITE;
    addDiffuse(a, b, albedo, v(0, 0));
  }
  for (const s of segs) {
    const t = unit(sub(s.b, s.a));
    let n = perp(t);
    const mid = add(s.a, sub(s.b, s.a), 0.5);
    if (dot(n, mid) > 0) n = v(-n.x, -n.y);
    s.n = n;
  }
}
var FLAT = { mid: v(1.29, -0.85), dir: fromAngle(18), half: 1.15 };
segs.push({ a: add(FLAT.mid, FLAT.dir, -FLAT.half), b: add(FLAT.mid, FLAT.dir, FLAT.half), kind: "mirror", n: perp(FLAT.dir), bin: -1 });
var ARC = { c: v(-0.104, 0.135), r: 3.4, a0: 13, a1: 47 };
var arcPts = [];
for (let k = 0; k <= 30; k++) arcPts.push(add(ARC.c, fromAngle(ARC.a0 + (ARC.a1 - ARC.a0) * k / 30), ARC.r));
for (let k = 0; k < 30; k++) {
  const a = arcPts[k];
  const b = arcPts[k + 1];
  segs.push({ a, b, kind: "mirror", n: unit(sub(ARC.c, add(a, sub(b, a), 0.5))), bin: -1 });
}
var A = SOURCE.axis;
var N = perp(A);
var at = (x, y) => add(add(SOURCE.center, A, x), N, y);
var HOUSING = [at(0.18, 0.95), at(-0.3, 0.95), at(-0.3, -0.95), at(0.18, -0.95)];
for (let k = 0; k < 3; k++) segs.push({ a: HOUSING[k], b: HOUSING[k + 1], kind: "black", n: v(0, 0), bin: -1 });
var binLength = new Float64Array(bins);
for (const s of segs) if (s.bin >= 0) binLength[s.bin] = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
var EPS = 1e-6;
function hit(o, d, skip) {
  let best = null;
  for (const s of segs) {
    if (s === skip) continue;
    const ex = s.b.x - s.a.x;
    const ey = s.b.y - s.a.y;
    const den = d.x * ey - d.y * ex;
    if (Math.abs(den) < 1e-12) continue;
    const rx = s.a.x - o.x;
    const ry = s.a.y - o.y;
    const t = (rx * ey - ry * ex) / den;
    const u = (rx * d.y - ry * d.x) / den;
    if (t > EPS && u >= 0 && u <= 1 && (!best || t < best.t)) best = { t, s, p: add(o, d, t) };
  }
  return best;
}

// src/beamtrace.ts
var GW = 336;
var GH = 184;
var CELL = 2 * ROOM_HALF.x / GW;
var BOUNCES = 8;
var GRID_SIZE = GW * GH * 3;
var toXYZw = (w) => {
  const xyz = [0, 0, 0];
  for (let i = 0; i < NS; i++) CMF.forEach((f, c) => xyz[c] += f(Math.min(nmAt(i), 670)) * w[i]);
  return xyz;
};
function track(a, b, xyz, into) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(len / (CELL * 0.6)));
  const step = len / n;
  for (let k = 0; k < n; k++) {
    const p = add(a, sub(b, a), (k + 0.5) / n);
    const gx = Math.floor((p.x + ROOM_HALF.x) / CELL);
    const gy = Math.floor((p.y + ROOM_HALF.y) / CELL);
    if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) continue;
    const o = (gy * GW + gx) * 3;
    into[o] += xyz[0] * step;
    into[o + 1] += xyz[1] * step;
    into[o + 2] += xyz[2] * step;
  }
}
var PHOTONS = 6e4;
var TPHOTONS = 6e4;
function traceRoom() {
  const FLUENCE_N = Array.from({ length: BOUNCES + 1 }, () => new Float64Array(GRID_SIZE));
  const POWER_N = new Float64Array(BOUNCES + 1);
  const MIRROR_OUT = [];
  const E = new Float64Array(binLength.length * NS);
  let seed = 19088743;
  const rand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const w = new Float64Array(NS);
  for (let k = 0; k < PHOTONS; k++) {
    let s = gauss() * SOURCE.waist;
    while (Math.abs(s) > 0.9) s = gauss() * SOURCE.waist;
    let o = add(SOURCE.center, N, s);
    let d = unit(add(A, N, Math.tan(gauss() * SOURCE.sigma)));
    for (let i = 0; i < NS; i++) w[i] = SUN[i] / PHOTONS;
    let skip = null;
    for (let bounce = 0; bounce < 40; bounce++) {
      const h = hit(o, d, skip);
      if (!h) break;
      const xyz = toXYZw(w);
      track(o, h.p, xyz, FLUENCE_N[Math.min(bounce, BOUNCES)]);
      POWER_N[Math.min(bounce, BOUNCES)] += xyz[1];
      if (h.s.kind === "black") break;
      if (h.s.kind === "mirror") {
        for (let i = 0; i < NS; i++) w[i] *= MIRROR_R;
        d = reflect(d, h.s.n);
        MIRROR_OUT.push({ p: h.p, d, s: h.s, xyz: toXYZw(w) });
      } else {
        if (dot(d, h.s.n) >= 0) break;
        const b = h.s.bin * NS;
        const len = binLength[h.s.bin];
        for (let i = 0; i < NS; i++) E[b + i] += w[i] / len;
        const alb = h.s.albedo;
        const p = alb.reduce((x, y) => x + y, 0) / NS;
        if (rand() > p) break;
        for (let i = 0; i < NS; i++) w[i] *= alb[i] / p;
        const st = 2 * rand() - 1;
        d = unit(add(add(v(0, 0), h.s.n, Math.sqrt(1 - st * st)), perp(h.s.n), st));
      }
      o = h.p;
      skip = h.s;
    }
  }
  return { E, POWER_N, FLUENCE_N, FLUENCE_T: traceT(E, MIRROR_OUT) };
}
function traceT(E, MIRROR_OUT) {
  const F = new Float64Array(GRID_SIZE);
  let sd = 124076833;
  const r = () => {
    sd ^= sd << 13;
    sd ^= sd >>> 17;
    sd ^= sd << 5;
    return (sd >>> 0) / 4294967296;
  };
  const power = [];
  const w = new Float64Array(NS);
  let total = 0;
  for (const s of segs) {
    if (s.bin < 0) continue;
    const b = s.bin * NS;
    for (let i = 0; i < NS; i++) w[i] = s.albedo[i] * E[b + i] * binLength[s.bin];
    const xyz = toXYZw(w);
    power.push({ s, xyz });
    total += xyz[1];
  }
  for (const { s, xyz } of power) {
    const x = TPHOTONS * xyz[1] / total;
    const n = Math.floor(x) + (r() < x - Math.floor(x) ? 1 : 0);
    const each = [xyz[0] / x, xyz[1] / x, xyz[2] / x];
    for (let k = 0; k < n; k++) {
      const p = add(s.a, sub(s.b, s.a), r());
      const st = 2 * r() - 1;
      const d = unit(add(add(v(0, 0), s.n, Math.sqrt(1 - st * st)), perp(s.n), st));
      const h = hit(p, d, s);
      if (h) track(p, h.p, each, F);
    }
  }
  for (const { p, d, s, xyz } of MIRROR_OUT) {
    const h = hit(p, d, s);
    if (h) track(p, h.p, xyz, F);
  }
  return F;
}
var MAGIC = 1111834957;
var shape = () => [MAGIC, GW, GH, binLength.length, NS, BOUNCES];
function pack(t) {
  const head = new Uint32Array(shape());
  const n32 = t.E.length + (BOUNCES + 2) * GRID_SIZE;
  const buf = new ArrayBuffer(head.byteLength + 8 * (BOUNCES + 1) + 4 * n32);
  new Uint32Array(buf, 0, head.length).set(head);
  new Float64Array(buf, head.byteLength, BOUNCES + 1).set(t.POWER_N);
  const f = new Float32Array(buf, head.byteLength + 8 * (BOUNCES + 1), n32);
  let o = 0;
  for (const a of [t.E, ...t.FLUENCE_N, t.FLUENCE_T]) {
    f.set(a, o);
    o += a.length;
  }
  return buf;
}
function unpack(buf) {
  const want = shape();
  if (buf.byteLength < 24) return null;
  const head = new Uint32Array(buf, 0, want.length);
  if (want.some((x, i) => head[i] !== x)) return null;
  const POWER_N = Float64Array.from(new Float64Array(buf, head.byteLength, BOUNCES + 1));
  const f = new Float32Array(buf, head.byteLength + 8 * (BOUNCES + 1));
  let o = 0;
  const take = (n) => Float64Array.from(f.subarray(o, o += n));
  const E = take(binLength.length * NS);
  const FLUENCE_N = Array.from({ length: BOUNCES + 1 }, () => take(GRID_SIZE));
  const FLUENCE_T = take(GRID_SIZE);
  return { E, POWER_N, FLUENCE_N, FLUENCE_T };
}
export {
  BOUNCES,
  CELL,
  GH,
  GRID_SIZE,
  GW,
  pack,
  toXYZw,
  traceRoom,
  track,
  unpack
};
