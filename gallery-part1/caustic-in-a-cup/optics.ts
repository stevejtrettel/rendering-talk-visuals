/**
 * The optics of the cup, as plain numbers (no three.js), so it can be checked
 * from node.
 *
 * The cup is the ellipse x^2/a^2 + y^2/b^2 = 1 about the origin (a = b = 1 is
 * the round cup), a mirror on its inside. A lamp is either inside it, or
 * outside at distance 1 / invD from the centre in the direction u (invD = 0 is
 * a lamp infinitely far away: parallel light). Light from outside comes in
 * over the rim, so the wall never blocks it on the way in and only reflects
 * from the inside.
 *
 * Every ray is followed for one reflection: from the lamp to the wall at P,
 * and from P along the reflected direction to the wall again at Q.
 */

export type Cup = { a: number; b: number };
export type Lamp = { inside: true; x: number; y: number } | { inside: false; ux: number; uy: number; invD: number };

/** 1 on the wall, less inside, more outside. */
export const level = (cup: Cup, x: number, y: number) => Math.hypot(x / cup.a, y / cup.b);

/** A lamp at a point of the plane. */
export function lampAt(cup: Cup, x: number, y: number): Lamp {
  if (level(cup, x, y) < 1) return { inside: true, x, y };
  const r = Math.hypot(x, y);
  return { inside: false, ux: x / r, uy: y / r, invD: 1 / r };
}

/** Outside the cup the light is narrowed to the cup, and this is how much of it is kept. */
function share(cup: Cup, lamp: Lamp & { inside: false }): number {
  if (lamp.invD <= 0) return 1;
  const g = level(cup, lamp.ux / lamp.invD, lamp.uy / lamp.invD);
  const s = Math.min(1, Math.max(0, (g - 1) / 0.6));
  return 0.5 + 0.5 * s * s * (3 - 2 * s);
}

/** How many rays a lamp of `n` rays sends into the cup. */
export function rayCount(cup: Cup, lamp: Lamp, n: number): number {
  return lamp.inside ? n : Math.max(2, Math.round(n * share(cup, lamp)));
}

/** From (sx, sy) inside or on the wall, along the unit direction d: how far to the wall ahead. */
function ahead(cup: Cup, sx: number, sy: number, dx: number, dy: number): number {
  const ia = 1 / (cup.a * cup.a), ib = 1 / (cup.b * cup.b);
  const A = dx * dx * ia + dy * dy * ib;
  const B = sx * dx * ia + sy * dy * ib;
  const C = sx * sx * ia + sy * sy * ib - 1;
  return (-B + Math.sqrt(Math.max(0, B * B - A * C))) / A;
}

/** The outward unit normal of the wall at the wall point (px, py). */
function normal(cup: Cup, px: number, py: number): [number, number] {
  const nx = px / (cup.a * cup.a), ny = py / (cup.b * cup.b);
  const m = Math.hypot(nx, ny) || 1;
  return [nx / m, ny / m];
}

/** Light arriving at the wall point P along d: where its reflection meets the wall again. */
function bounce(cup: Cup, px: number, py: number, dx: number, dy: number): [number, number] {
  const [nx, ny] = normal(cup, px, py);
  const dn = dx * nx + dy * ny;
  const rx = dx - 2 * dn * nx;
  const ry = dy - 2 * dn * ny;
  const ia = 1 / (cup.a * cup.a), ib = 1 / (cup.b * cup.b);
  const A = rx * rx * ia + ry * ry * ib;
  const B = px * rx * ia + py * ry * ib;
  const t = (-2 * B) / A;
  return [px + t * rx, py + t * ry];
}

/**
 * The rays, written into `out` six numbers apiece: where the ray starts being
 * drawn (the lamp, or a point `reach` back along the ray when the lamp is too
 * far to draw), where it meets the wall, and where its reflection meets the
 * wall again. Returns how many rays were written.
 *
 * A lamp sends its rays evenly in angle. From outside, only the rays that meet
 * the cup are sent, evenly in angle between the two that graze it; from
 * infinity, evenly across the cup's width.
 */
export function traceRays(cup: Cup, lamp: Lamp, n: number, reach: number, out: Float32Array): number {
  const count = rayCount(cup, lamp, n);
  // For a lamp outside: the direction to the centre, and how far to either
  // side of it the grazing rays lie. Found in the coordinates where the cup is
  // a unit circle, where it is the circle's own construction.
  let mid = 0, lo = 0, hi = 0, lx = 0, ly = 0;
  if (!lamp.inside && lamp.invD > 0) {
    lx = lamp.ux / lamp.invD;
    ly = lamp.uy / lamp.invD;
    const cx = lx / cup.a, cy = ly / cup.b;
    const g = Math.hypot(cx, cy);
    const alpha = Math.asin(Math.min(1, 1 / g));
    const base = Math.atan2(-cy, -cx);
    mid = Math.atan2(-ly, -lx);
    const side = (s: number) => {
      const t = base + s * alpha;
      let d = Math.atan2(cup.b * Math.sin(t), cup.a * Math.cos(t)) - mid;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return d;
    };
    lo = side(-1);
    hi = side(1);
  }
  for (let i = 0; i < count; i++) {
    let sx: number, sy: number, px: number, py: number, dx: number, dy: number;
    if (lamp.inside) {
      const ang = (2 * Math.PI * (i + 0.5)) / count;
      dx = Math.cos(ang);
      dy = Math.sin(ang);
      const t = ahead(cup, lamp.x, lamp.y, dx, dy);
      sx = lamp.x;
      sy = lamp.y;
      px = sx + t * dx;
      py = sy + t * dy;
    } else {
      const v = ((2 * (i + 0.5)) / count - 1) * 0.9995;
      // A point of the ray near the cup, to measure from: far lamps are far.
      let fx: number, fy: number;
      if (lamp.invD > 0) {
        const ang = mid + lo + ((v + 1) / 2) * (hi - lo);
        dx = Math.cos(ang);
        dy = Math.sin(ang);
        const along = lx * dx + ly * dy;
        fx = lx - along * dx;
        fy = ly - along * dy;
      } else {
        dx = -lamp.ux;
        dy = -lamp.uy;
        const nx = -dy, ny = dx;
        const w = Math.hypot(cup.a * nx, cup.b * ny);
        fx = v * w * nx;
        fy = v * w * ny;
      }
      const t = ahead(cup, fx, fy, dx, dy);
      px = fx + t * dx;
      py = fy + t * dy;
      if (lamp.invD > 1 / reach) {
        sx = lx;
        sy = ly;
      } else {
        sx = px - dx * reach;
        sy = py - dy * reach;
      }
    }
    const [qx, qy] = bounce(cup, px, py, dx, dy);
    const o = i * 6;
    out[o] = sx;
    out[o + 1] = sy;
    out[o + 2] = px;
    out[o + 3] = py;
    out[o + 4] = qx;
    out[o + 5] = qy;
  }
  return count;
}

/** The unit direction in which the lamp's light arrives at the wall point (cx, cy). */
function arriving(lamp: Lamp, cx: number, cy: number): [number, number] {
  let dx: number, dy: number;
  if (lamp.inside) {
    dx = cx - lamp.x;
    dy = cy - lamp.y;
  } else {
    dx = cx * lamp.invD - lamp.ux;
    dy = cy * lamp.invD - lamp.uy;
  }
  const m = Math.hypot(dx, dy) || 1;
  return [dx / m, dy / m];
}

/**
 * Zero exactly when the ray reflected at the wall point with parameter phi
 * passes through (x, y). NaN where the lamp's light cannot reach that wall
 * point from the inside.
 */
function miss(cup: Cup, lamp: Lamp, phi: number, x: number, y: number): number {
  const cx = cup.a * Math.cos(phi), cy = cup.b * Math.sin(phi);
  const [dx, dy] = arriving(lamp, cx, cy);
  const [nx, ny] = normal(cup, cx, cy);
  const dn = dx * nx + dy * ny;
  if (dn <= 0) return NaN;
  const rx = dx - 2 * dn * nx;
  const ry = dy - 2 * dn * ny;
  return rx * (y - cy) - ry * (x - cx);
}

/**
 * Every once-reflected ray through the point (x, y) of the cup: the parameters
 * of the wall points they reflect at. Found as the sign changes of `miss` on a
 * fine scan of the wall, each then bisected.
 */
export function raysThrough(cup: Cup, lamp: Lamp, x: number, y: number, steps = 2880): number[] {
  const out: number[] = [];
  let prevPhi = 0;
  let prev = miss(cup, lamp, 0, x, y);
  for (let i = 1; i <= steps; i++) {
    const phi = (2 * Math.PI * i) / steps;
    const cur = miss(cup, lamp, phi, x, y);
    if (prev === 0 && !Number.isNaN(cur)) out.push(prevPhi);
    else if (!Number.isNaN(prev) && !Number.isNaN(cur) && prev * cur < 0) {
      let lo = prevPhi, hi = phi, flo = prev;
      for (let k = 0; k < 48; k++) {
        const m = (lo + hi) / 2;
        const fm = miss(cup, lamp, m, x, y);
        if (flo * fm <= 0) hi = m;
        else {
          lo = m;
          flo = fm;
        }
      }
      out.push((lo + hi) / 2);
    }
    prev = cur;
    prevPhi = phi;
  }
  return out;
}

/** One ray as drawn: start, wall point, and where the reflection meets the wall again. */
export function rayVia(cup: Cup, lamp: Lamp, phi: number, reach: number): [number, number, number, number, number, number] {
  const px = cup.a * Math.cos(phi), py = cup.b * Math.sin(phi);
  const [dx, dy] = arriving(lamp, px, py);
  const [qx, qy] = bounce(cup, px, py, dx, dy);
  let sx: number, sy: number;
  if (lamp.inside) {
    sx = lamp.x;
    sy = lamp.y;
  } else if (lamp.invD > 1 / reach) {
    sx = lamp.ux / lamp.invD;
    sy = lamp.uy / lamp.invD;
  } else {
    sx = px - dx * reach;
    sy = py - dy * reach;
  }
  return [sx, sy, px, py, qx, qy];
}
