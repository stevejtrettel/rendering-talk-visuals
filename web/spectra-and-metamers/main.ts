/**
 * Spectra, metamers, and the kernel of the eye.
 *
 * This page absorbs two of the talk's clips whole — `pixel-response` (a
 * spectrum meets three curves and becomes three numbers) and `metamerism` (so
 * the map has a kernel, and here is a walk along it). They are two clips
 * because a slide cannot be touched: one has to animate the incoming spectrum,
 * the other has to animate the walk, and neither can do both. Given a mouse
 * they are one object — a reflectance you drag, and everything downstream of
 * it — and the walk becomes something you do rather than watch.
 *
 * `ray-spectrum`'s claim (a ray carries a function, not a colour) is the
 * premise here rather than a panel, and `pixel-image` is NOT folded in: "an
 * image is one value per pixel" is a different sentence and wants its own
 * picture. The presets are named after the still life it photographs, and that
 * is the whole of the connection.
 *
 * ## The claim, and why the walk is exact
 *
 * A reflectance under a lamp is a spectrum; the eye integrates it against three
 * fixed curves. On the sampled band that is a linear map R^97 -> R^3, so its
 * kernel is 94-dimensional and almost every spectrum has an enormous set of
 * partners it is indistinguishable from.
 *
 * The `fibre` slider walks a line in that kernel. It is not a fit and not a
 * near-match: the direction is built by Gram-Schmidt to be exactly orthogonal,
 * in the band's inner product, to all three functionals
 *
 *     r  |->  integral of E(lambda) r(lambda) cmf_c(lambda) d lambda,
 *
 * so the three numbers under that lamp do not move at all — not to three
 * decimals, not to any. Which is why the *other* lamp's swatch is the whole
 * demo: same curve, same eye, different lamp, and the match collapses.
 *
 * ## What is a choice here, and stated
 *
 * - Both swatches are adapted to their own lamp's white point (crude von
 *   Kries, in `src/spectra.ts`). Without it the fluorescent panel is a global
 *   green cast and the picture stops being about the two reflectances.
 * - Out-of-gamut colours are desaturated toward the achromatic axis rather
 *   than clipped per channel, which is `response.ts`'s choice and preserves hue.
 * - The walk's amplitude is scaled so the reflectance stays inside [0.005, 1].
 *   That is a shorter walk, never a clamped one: clamping is nonlinear and
 *   would break the very metamerism the demo claims. A curve you have dragged
 *   hard against the ceiling therefore has a visibly *smaller* fibre to roam,
 *   and that is a true fact about it rather than a limitation of the demo.
 *
 * The curve through the control points is a monotone cubic (Fritsch-Carlson),
 * not Catmull-Rom, for the same reason: a spline that overshoots between two
 * dragged points would leave the physical range on its own.
 */

import * as THREE from 'three';
import { createWebDemo } from '@/web';
import { C, css } from '@/style';
import { polyline, setPolyline, type Pt } from '@/lines';
import { label, setText } from '@/text';
import { xyzToDisplay } from '@/response';
import {
  NS,
  WL0,
  WL1,
  wavelength,
  zeros,
  sample,
  dot,
  times,
  axpy,
  orthonormalise,
  projectOut,
  functionals,
  measure,
  measureUnder,
  adapt,
  RESP,
  LAMPS,
  type LampName,
  type Spectrum,
  type XYZ,
} from '@/spectra';

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

const HALF_W = 8;
const HALF_H = 4.3;

/** Left column: the reflectance you drag, and the light it sends on. */
const A = { x0: -7.7, x1: -3.0 };
/** Middle column: the three channels, stacked. */
const B = { x0: -2.5, x1: 3.6 };
/** Right column: the two swatches. */
const D = { x0: 4.3, x1: 7.7 };

const REFL = { y0: 0.55, y1: 3.55 };
const EMIT = { y0: -3.45, y1: -0.45 };

/** One row per channel, top to bottom: X, Y, Z. */
const ROW_H = 2.15;
const ROW_TOP = 3.55;
const rowBase = (c: number) => ROW_TOP - c * (ROW_H + 0.42) - ROW_H;
/**
 * The curves get the left of the row; the bar its right end. The bar has to be
 * long enough that the three of them can be compared by eye, since "the three
 * areas are the value" is the row's whole claim.
 */
const GRAPH_X1 = 1.3;
const BAR_X0 = 1.6;

const SW_H = 2.5;
/** Gap sized for two lines of caption under each swatch, not for air. */
const swatchY = (i: number) => 3.55 - i * (SW_H + 1.15) - SW_H / 2;

const CHANNEL_NAMES = ['X', 'Y', 'Z'] as const;
const CHANNEL_COLORS = [C.rust, C.moss, C.blue] as const;

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

const { stage, panel, drag } = createWebDemo({
  title: 'Spectra, Metamers and the Eye',
  subtitle: 'the response map, and the 94 dimensions it cannot see',
  camera: 'ortho',
  controls: false,
  lights: false,
  content: { halfWidth: HALF_W, halfHeight: HALF_H },
  about: [
    'Light arriving somewhere is not a colour, it is a *function*: how much energy at each wavelength. Your eye does not keep that function. It integrates it against three fixed curves and keeps *three numbers* — and everything you have ever seen is the image of that map.',
    'Drag the dots to reshape the reflectance on the left — the axis runs across the visible band, 400 nm at the left edge to 700 nm at the right. The lamp shines on it, the product meets the three curves in the middle, the three areas become three numbers, and the numbers become the colour on the right.',
    'Then drag *walk*, under “the fibre”. The curve changes shape completely and the first swatch does not move at all — not slightly, exactly. Those are metamers: different spectra the eye cannot tell apart. The map from 97 numbers to 3 has a 94-dimensional kernel, and you are walking a line in it.',
    'The second swatch is lit by the other lamp, and it drifts the whole time. A metameric match is a match *under one illuminant*. Change the light and it falls apart — which is why a shirt and a jacket can match in the shop and clash in the street.',
  ],
});

stage.duration = 24;

// ---------------------------------------------------------------------------
// The reflectance, as control points
// ---------------------------------------------------------------------------

const LO = 0.005;
const HI = 1;

const PRESETS = {
  sage: [0.36, 0.33, 0.34, 0.46, 0.6, 0.55, 0.42, 0.38, 0.37],
  fruit: [0.09, 0.07, 0.07, 0.08, 0.14, 0.46, 0.82, 0.9, 0.9],
  bottle: [0.14, 0.19, 0.34, 0.55, 0.62, 0.44, 0.19, 0.13, 0.12],
  slate: [0.5, 0.52, 0.5, 0.47, 0.45, 0.44, 0.44, 0.45, 0.46],
} as const;
type PresetName = keyof typeof PRESETS;

const NCTRL = PRESETS.sage.length;
/** Control wavelengths, evenly across the band. */
const CTRL_NM = Array.from({ length: NCTRL }, (_, i) => WL0 + ((WL1 - WL0) * i) / (NCTRL - 1));

const ctrl = Float64Array.from(PRESETS.sage);

/**
 * Monotone cubic through the control points (Fritsch-Carlson). Chosen over
 * Catmull-Rom because it provably never overshoots a bracketing pair, so a
 * curve whose control points are all in [LO, HI] is itself in [LO, HI] and the
 * demo never has to clamp a physical quantity back into range.
 */
function pchip(xs: number[], ys: Float64Array): (x: number) => number {
  const n = xs.length;
  const h: number[] = [];
  const delta: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i]);
    delta.push((ys[i + 1] - ys[i]) / h[i]);
  }

  const m = new Array<number>(n).fill(0);
  m[0] = delta[0];
  m[n - 1] = delta[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (delta[i - 1] * delta[i] <= 0) {
      m[i] = 0; // a local extremum: flat here is what stops the overshoot
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i]);
    }
  }

  return (x: number) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const t = (x - xs[i]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      ys[i] * (2 * t3 - 3 * t2 + 1) +
      h[i] * m[i] * (t3 - 2 * t2 + t) +
      ys[i + 1] * (-2 * t3 + 3 * t2) +
      h[i] * m[i + 1] * (t3 - t2)
    );
  };
}

const base = zeros();
function rebuildBase(): void {
  const f = pchip(CTRL_NM, ctrl);
  for (let k = 0; k <= NS; k++) base[k] = Math.min(HI, Math.max(LO, f(wavelength(k))));
}
rebuildBase();

// ---------------------------------------------------------------------------
// The fibre
// ---------------------------------------------------------------------------

const gauss = (nm: number, c: number, s: number) => Math.exp(-0.5 * ((nm - c) / s) ** 2);

/**
 * A direction in the kernel of the chosen lamp's response, picked to move the
 * *other* lamp's reading as far as possible.
 *
 * Smooth bumps first, with the chosen lamp's three functionals projected out —
 * that is the smooth part of the kernel, and smooth matters because a jagged
 * direction would be a perfectly valid metamer and an unreadable picture.
 * Then the other lamp's own three functionals are projected *into* that
 * subspace, which is precisely the set of moves that leave this lamp blind
 * while pulling hardest on the other one.
 */
function kernelDirection(lamp: Spectrum, other: Spectrum): Spectrum {
  const blind = orthonormalise(functionals(lamp));

  const centres: number[] = [];
  for (let c = 415; c <= 685; c += 27) centres.push(c);
  const smooth = orthonormalise(
    centres.map((c) => projectOut(sample((nm) => gauss(nm, c, 34)), blind)),
  );

  const pulls = orthonormalise(
    [0, 1, 2].map((c) => {
      const psi = times(other, RESP[c] as Spectrum);
      // The component of psi lying inside the smooth kernel.
      const inSmooth = zeros();
      for (const b of smooth) {
        const f = dot(psi, b);
        for (let k = 0; k <= NS; k++) inSmooth[k] += f * b[k];
      }
      return inSmooth;
    }),
  );

  // The strongest single direction available. If the projection collapsed —
  // it does not for these two lamps, but a degenerate pair would — fall back
  // to the smooth kernel so the slider still does something honest.
  return pulls[0] ?? smooth[0];
}

let lamp: LampName = 'daylight';
const other = (): LampName => (lamp === 'daylight' ? 'fluorescent' : 'daylight');

let direction = kernelDirection(LAMPS[lamp], LAMPS[other()]);

/**
 * How far the walk can go before the reflectance leaves [LO, HI]. Symmetric,
 * so the slider's zero is the curve you drew and its ends are as far as the
 * physics allows in either direction.
 */
function fibreAmplitude(): number {
  let a = Infinity;
  for (let k = 0; k <= NS; k++) {
    const d = direction[k];
    if (Math.abs(d) < 1e-9) continue;
    a = Math.min(a, (HI - base[k]) / Math.abs(d), (base[k] - LO) / Math.abs(d));
  }
  return Number.isFinite(a) ? a : 0;
}

let walk = 0;
const refl = zeros();
const incident = zeros();

function rebuildReflectance(): void {
  axpy(base, walk * fibreAmplitude(), direction, refl);
  times(LAMPS[lamp], refl, incident);
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

const scene = stage.scene;

/** x position of a wavelength inside a panel. */
const xAt = (k: number, x0: number, x1: number) => x0 + ((x1 - x0) * k) / NS;

/** A dim frame and baseline for a panel, so an empty region still reads. */
function frame(x0: number, x1: number, y0: number, y1: number): void {
  scene.add(
    polyline(
      [
        [x0, y0, -0.2],
        [x1, y0, -0.2],
      ],
      { color: C.slateDeep, width: 2 },
    ),
  );
  scene.add(
    polyline(
      [
        [x0, y0, -0.2],
        [x0, y1, -0.2],
      ],
      { color: C.slateDeep, width: 2 },
    ),
  );
}

/**
 * A filled region under a curve, as one triangle strip updated in place.
 *
 * The area *is* the number the bar shows, so drawing the curve alone and
 * printing the integral beside it would be asking the viewer to take the
 * connection on trust. Filling it makes the bar a measurement of something
 * visible.
 */
function makeFill(color: number, opacity: number): {
  mesh: THREE.Mesh;
  set: (ys: (k: number) => number, x0: number, x1: number, y0: number) => void;
} {
  const n = NS + 1;
  const pos = new Float32Array(n * 2 * 3);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const index: number[] = [];
  for (let k = 0; k < NS; k++) {
    const a = 2 * k;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geom.setIndex(index);

  const mesh = new THREE.Mesh(
    geom,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  mesh.renderOrder = 1;

  return {
    mesh,
    set(ys, x0, x1, y0) {
      for (let k = 0; k <= NS; k++) {
        const x = xAt(k, x0, x1);
        pos[6 * k] = x;
        pos[6 * k + 1] = y0;
        pos[6 * k + 2] = -0.05;
        pos[6 * k + 3] = x;
        pos[6 * k + 4] = ys(k);
        pos[6 * k + 5] = -0.05;
      }
      geom.attributes.position.needsUpdate = true;
      geom.computeBoundingSphere();
    },
  };
}

const flatPts = (n: number, y: number): Pt[] =>
  Array.from({ length: n }, (_, i) => [i, y, 0] as Pt);

// ---------------------------------------------------------------------------
// Panel A — the reflectance, and the light leaving it
// ---------------------------------------------------------------------------

frame(A.x0, A.x1, REFL.y0, REFL.y1);
frame(A.x0, A.x1, EMIT.y0, EMIT.y1);

const reflY = (v: number) => REFL.y0 + (REFL.y1 - REFL.y0) * Math.min(v, 1);

/** Where you drew it, held still while the fibre walk moves away from it. */
const ghostCurve = polyline(flatPts(NS + 1, 0), {
  color: C.slateDeep,
  width: 2.5,
  dashed: true,
  dashSize: 0.11,
  gapSize: 0.09,
});
scene.add(ghostCurve);

const reflCurve = polyline(flatPts(NS + 1, 0), { color: C.bone, width: 4.5 });
scene.add(reflCurve);

/** The lamp, faint, over the panel it multiplies into. */
const lampCurve = polyline(flatPts(NS + 1, 0), { color: C.ochreDeep, width: 2.5 });
scene.add(lampCurve);

const emitFill = makeFill(C.ochre, 0.42);
scene.add(emitFill.mesh);
const emitCurve = polyline(flatPts(NS + 1, 0), { color: C.ochre, width: 3.5 });
scene.add(emitCurve);

/** The nine draggable dots. Big enough to hit with a thumb. */
const DOT_R = 0.12;
const dots = Array.from({ length: NCTRL }, () => {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(DOT_R, 24),
    new THREE.MeshBasicMaterial({ color: C.bone }),
  );
  m.position.z = 0.3;
  scene.add(m);
  return m;
});

const dotX = (i: number) => A.x0 + ((A.x1 - A.x0) * i) / (NCTRL - 1);

// ---------------------------------------------------------------------------
// Panel B — three channels
// ---------------------------------------------------------------------------

/** The tallest any cmf gets, so all three rows share one vertical scale. */
const CMF_MAX = (() => {
  let m = 0;
  for (const r of RESP) for (const v of r) m = Math.max(m, v);
  return m;
})();

const rows = CHANNEL_NAMES.map((name, c) => {
  const y0 = rowBase(c);
  frame(B.x0, GRAPH_X1, y0, y0 + ROW_H);

  // The observer's own curve, dim: it is fixed scenery, not a variable.
  const cmf = polyline(
    Array.from({ length: NS + 1 }, (_, k) => [
      xAt(k, B.x0, GRAPH_X1),
      y0 + (ROW_H * (RESP[c] as Spectrum)[k]) / CMF_MAX,
      -0.1,
    ] as Pt),
    { color: C.slateDeep, width: 2.5 },
  );
  scene.add(cmf);

  const fill = makeFill(CHANNEL_COLORS[c], 0.5);
  scene.add(fill.mesh);
  const curve = polyline(flatPts(NS + 1, 0), { color: CHANNEL_COLORS[c], width: 3 });
  scene.add(curve);

  // The bar the area becomes.
  const bar = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 0.34),
    new THREE.MeshBasicMaterial({ color: CHANNEL_COLORS[c] }),
  );
  bar.position.z = 0.05;
  scene.add(bar);
  scene.add(
    polyline(
      [
        [BAR_X0, y0 + 0.42, -0.15],
        [B.x1, y0 + 0.42, -0.15],
      ],
      { color: C.slateDeep, width: 2 },
    ),
  );

  scene.add(
    label(name, {
      size: 0.3,
      color: CHANNEL_COLORS[c],
      anchorX: 'left',
      anchorY: 'bottom',
      position: [BAR_X0, y0 + 0.62, 0.1],
    }),
  );
  const value = label('0.000', {
    size: 0.26,
    color: C.ash,
    anchorX: 'right',
    anchorY: 'bottom',
    position: [B.x1, y0 + 0.62, 0.1],
  });
  scene.add(value);

  return { y0, fill, curve, bar, value };
});

/** A full bar means this much — fixed, so the three bars are comparable. */
const BAR_FULL = 1.15;

// ---------------------------------------------------------------------------
// Panel D — the two swatches
// ---------------------------------------------------------------------------

const swatches = [0, 1].map((i) => {
  const w = D.x1 - D.x0;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, SW_H),
    // A swatch shows a *computed* colour, so it must be the colour it says it
    // is: no tone mapping, and the value handed over with its space named.
    new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }),
  );
  mesh.position.set((D.x0 + D.x1) / 2, swatchY(i), -0.1);
  scene.add(mesh);

  scene.add(
    polyline(
      [
        [D.x0, swatchY(i) - SW_H / 2, 0.05],
        [D.x1, swatchY(i) - SW_H / 2, 0.05],
      ],
      { color: C.slateDeep, width: 2 },
    ),
  );

  // Two lines, not two ends of one: the swatch is only 3.4 wide and a name
  // and a triple of numbers do not both fit across it.
  const name = label('', {
    size: 0.28,
    color: C.bone,
    anchorX: 'left',
    anchorY: 'top',
    position: [D.x0, swatchY(i) - SW_H / 2 - 0.16, 0.1],
  });
  const reading = label('', {
    size: 0.22,
    color: C.ash,
    anchorX: 'left',
    anchorY: 'top',
    position: [D.x0, swatchY(i) - SW_H / 2 - 0.6, 0.1],
  });
  scene.add(name, reading);
  return { mesh, name, reading };
});

// ---------------------------------------------------------------------------
// Fixed labels
// ---------------------------------------------------------------------------

const mid = (a: number, b: number) => (a + b) / 2;

/** Centred *below* the graph it names — the deck's rule, kept. */
function caption(text: string, x: number, y: number, color = C.ash): void {
  scene.add(
    label(text, { size: 0.26, color, anchorX: 'center', anchorY: 'top', position: [x, y, 0.1] }),
  );
}

caption('reflectance', mid(A.x0, A.x1), REFL.y0 - 0.16);
const emitCaption = label('', {
  size: 0.26,
  color: C.ash,
  anchorX: 'center',
  anchorY: 'top',
  position: [mid(A.x0, A.x1), EMIT.y0 - 0.16, 0.1],
});
scene.add(emitCaption);
caption('standard observer', mid(B.x0, B.x1), rowBase(2) - 0.16);

// Wavelength ticks on the two panels that are functions of it. Ticks and no
// numbers, which is the deck's convention — and here also the only thing that
// fits: a row of numbers under the lower panel falls off a short window, and
// the band is named in the text instead.
for (const nm of [450, 500, 550, 600, 650]) {
  const k = ((nm - WL0) / (WL1 - WL0)) * NS;
  for (const p of [REFL, EMIT]) {
    scene.add(
      polyline(
        [
          [xAt(k, A.x0, A.x1), p.y0, -0.2],
          [xAt(k, A.x0, A.x1), p.y0 - 0.1, -0.2],
        ],
        { color: C.slateDeep, width: 2 },
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Interaction
// ---------------------------------------------------------------------------

/**
 * Idle autoplay: the page walks its own fibre until someone touches it, so a
 * visitor who does nothing still sees the point being made. Any interaction
 * stops it for good — a control that keeps moving after you have used it is
 * infuriating, and the demo has already shown what it wanted to.
 */
let auto = true;

let walkControl: { show(v: number): void };

function stopAuto(): void {
  if (!auto) return;
  auto = false;
  autoToggle.show(false);
}

for (let i = 0; i < NCTRL; i++) {
  drag.add({
    get: () => [dotX(i), reflY(ctrl[i]), 0.3],
    set: (p) => {
      stopAuto();
      const v = (p.y - REFL.y0) / (REFL.y1 - REFL.y0);
      ctrl[i] = Math.min(HI, Math.max(LO, v));
      rebuildBase();
      presetControl.show(NO_PRESET);
    },
    pick: 26,
  });
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

panel.group('curve');

// Typed as plain strings so that dragging a dot can deselect every preset by
// showing a name that is not one of them — the curve is no longer any of these.
const NO_PRESET = '';
const presetControl = panel.choice<string>(
  'preset',
  Object.keys(PRESETS),
  'sage',
  (name) => {
    stopAuto();
    ctrl.set(PRESETS[name as PresetName]);
    rebuildBase();
    walk = 0;
    walkControl.show(0);
  },
);

panel.group('light');

panel.choice('lamp', ['daylight', 'fluorescent'] as const, 'daylight', (v) => {
  stopAuto();
  lamp = v as LampName;
  direction = kernelDirection(LAMPS[lamp], LAMPS[other()]);
});

panel.group('the fibre');

walkControl = panel.slider(
  'walk',
  { min: -1, max: 1, step: 0.005, value: 0, format: (v) => v.toFixed(2) },
  (v) => {
    stopAuto();
    walk = v;
  },
);

const autoToggle = panel.toggle('auto', true, (v) => {
  auto = v;
});

/**
 * The claim, as two numbers. One of these is pinned at zero for the whole walk
 * and the other is not, and which is which is exactly what the lamp choice
 * decides — so both are always on screen rather than one relabelled.
 */
panel.group('shift in the value');
const driftReadout = {
  daylight: panel.readout('daylight', '0.0000'),
  fluorescent: panel.readout('fluorescent', '0.0000'),
};

panel.button('reset', () => {
  stopAuto();
  ctrl.set(PRESETS.sage);
  rebuildBase();
  walk = 0;
  walkControl.show(0);
  presetControl.show('sage');
});

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------

const WHITE: Record<LampName, XYZ> = {
  daylight: measureUnder(LAMPS.daylight, sample(() => 1)),
  fluorescent: measureUnder(LAMPS.fluorescent, sample(() => 1)),
};

const tmpColor = new THREE.Color();
const product = zeros();

stage.frame((t) => {
  // Autoplay rides `t`, so the page is still a pure function of time and an
  // export of it is exact — the walk is a returning motion, so no hold.
  if (auto) {
    walk = Math.sin(2 * Math.PI * stage.progress(t));
    walkControl.show(walk);
  }
  rebuildReflectance();

  // --- panel A ---
  setPolyline(
    ghostCurve,
    Array.from({ length: NS + 1 }, (_, k) => [xAt(k, A.x0, A.x1), reflY(base[k]), 0.1] as Pt),
  );
  setPolyline(
    reflCurve,
    Array.from({ length: NS + 1 }, (_, k) => [xAt(k, A.x0, A.x1), reflY(refl[k]), 0.2] as Pt),
  );
  for (let i = 0; i < NCTRL; i++) dots[i].position.set(dotX(i), reflY(ctrl[i]), 0.3);

  const L = LAMPS[lamp];
  setPolyline(
    lampCurve,
    Array.from(
      { length: NS + 1 },
      (_, k) => [xAt(k, A.x0, A.x1), EMIT.y0 + (EMIT.y1 - EMIT.y0) * L[k], 0.05] as Pt,
    ),
  );
  const emitY = (k: number) => EMIT.y0 + (EMIT.y1 - EMIT.y0) * Math.min(incident[k], 1);
  emitFill.set(emitY, A.x0, A.x1, EMIT.y0);
  setPolyline(
    emitCurve,
    Array.from({ length: NS + 1 }, (_, k) => [xAt(k, A.x0, A.x1), emitY(k), 0.15] as Pt),
  );
  setText(emitCaption, `what reaches the eye  ·  ${lamp}`);

  // --- panel B ---
  const value = measure(incident);
  for (let c = 0; c < 3; c++) {
    const r = rows[c];
    times(incident, RESP[c] as Spectrum, product);
    const y = (k: number) => r.y0 + (ROW_H * product[k]) / CMF_MAX;
    r.fill.set(y, B.x0, GRAPH_X1, r.y0);
    setPolyline(
      r.curve,
      Array.from({ length: NS + 1 }, (_, k) => [xAt(k, B.x0, GRAPH_X1), y(k), 0.1] as Pt),
    );

    const frac = Math.min(value[c] / BAR_FULL, 1);
    const w = Math.max(frac * (B.x1 - BAR_X0), 1e-4);
    r.bar.scale.x = w;
    r.bar.position.set(BAR_X0 + w / 2, r.y0 + 0.42 + 0.17, 0.05);
    setText(r.value, value[c].toFixed(3));
  }

  // --- panel D ---
  const names: LampName[] = [lamp, other()];
  for (let i = 0; i < 2; i++) {
    const v = adapt(measureUnder(LAMPS[names[i]], refl), WHITE[names[i]]);
    const [r, g, b] = xyzToDisplay(...v).rgb;
    tmpColor.setRGB(r, g, b, THREE.SRGBColorSpace);
    (swatches[i].mesh.material as THREE.MeshBasicMaterial).color.copy(tmpColor);
    setText(swatches[i].name, i === 0 ? `${names[i]} — fixed` : `${names[i]} — drifts`);
    setText(swatches[i].reading, v.map((x) => x.toFixed(2)).join('  '));
  }

  // Distance travelled by each lamp's reading since the curve you drew.
  for (const n of ['daylight', 'fluorescent'] as LampName[]) {
    const from = measureUnder(LAMPS[n], base);
    const to = measureUnder(LAMPS[n], refl);
    driftReadout[n].show(Math.max(...from.map((x, i) => Math.abs(x - to[i]))).toFixed(4));
  }
});

stage.start();

/**
 * The demo's own sanity check, in the console.
 *
 * The claim on screen is that walking to the end of the fibre moves the three
 * numbers by nothing at all. That is an assertion about floating-point
 * arithmetic, not about the picture, so it is checked rather than trusted: a
 * change to the band, the quadrature or the Gram-Schmidt that quietly breaks
 * orthogonality would leave the swatch drifting and the demo lying.
 */
{
  const far = axpy(base, fibreAmplitude(), direction);
  const here = measureUnder(LAMPS[lamp], base);
  const there = measureUnder(LAMPS[lamp], far);
  const drift = Math.max(...here.map((x, i) => Math.abs(x - there[i])));

  const otherHere = measureUnder(LAMPS[other()], base);
  const otherThere = measureUnder(LAMPS[other()], far);
  const swing = Math.max(...otherHere.map((x, i) => Math.abs(x - otherThere[i])));

  console.log(
    `%cfibre: drift under ${lamp} ${drift.toExponential(2)} · swing under ${other()} ${swing.toFixed(4)} · amplitude ${fibreAmplitude().toFixed(3)}`,
    `color:${css(drift < 1e-5 && swing > 1e-3 ? C.moss : C.rust)}`,
  );
}
