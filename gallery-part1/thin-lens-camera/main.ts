/**
 * A thin-lens camera.
 *
 *   The question     Why is one distance sharp and everything else blurred?
 *   What you change  Where the rays meet (drag the ochre point: along the
 *                    axis it sets the distance in focus, across it chooses
 *                    the pixel), how wide the lens is open (drag the lens's
 *                    edge; closed all the way it is a pinhole), and where the
 *                    card is (drag it). The two sliders are the same focus
 *                    and aperture. A pixel can also be chosen on the image.
 *   What you read    Where the chosen pixel's rays meet: one point of the
 *                    plane in focus. How much of the card (or the wall) they
 *                    cover when they reach it: the bracket behind it, with
 *                    the count in stripes written at it, or "sharp". And the
 *                    image the 32 pixels make, sharp where the plane in focus
 *                    meets something, blurred elsewhere.
 *
 * Words on the page are kept to the fewest (Steve, 2026-12-04): the figure at
 * the bracket, "image" and "sensor" (the two strips are otherwise two
 * unexplained rows of colour), and the two slider names. The lens, the card,
 * the wall and the plane in focus are drawn, not named.
 *
 * Gallery build of the talk's thin-lens-camera and pinhole-camera (2D). The
 * mathematics is theirs: pixel j does not see one ray but a fan, one ray
 * through every point a of the lens. A thin lens sends all the light leaving
 * one point F_j of the plane in focus, and reaching the lens, onto pixel j;
 * F_j is where the line from the pixel through the lens's centre meets that
 * plane. So the ray through lens point a is the line from a through F_j, and
 * the pixel's value is the average of what those rays bring back,
 *
 *     L_j = (1/|A|) \int_A L(a, unit(F_j - a)) da,
 *
 * computed at K points spread evenly across the lens. With the aperture at 0
 * every fan is the one ray through the centre: the pinhole camera.
 *
 * What is different from the talk clips: no scan and no clock (nothing moves
 * unless it is dragged), and the scene is not the baked room but two flat
 * striped things, a card that can be moved and a wall behind it, so that
 * "sharp" and "blurred" can be read off the image as stripes kept or mixed.
 * As in the clips the sensor stays where it is and focusing moves the plane
 * (the lens changes strength), and the camera does not shade the scene.
 *
 * Everything is laid out along the optical axis (x) and across it (y). On a
 * tall screen the whole diagram is turned a quarter turn, camera at the
 * bottom looking up.
 *
 * Query: ?focus= (distance from the lens), ?aperture= (0..1), ?px= (0..31),
 * ?card=depth,across, ?look=dark.
 */

import * as THREE from 'three';
import { C, flat } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline } from '@/lines';
import { label, setText } from '@/text';

const qs = new URLSearchParams(location.search);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const param = (key: string, fallback: number, lo: number, hi: number) => {
  const raw = qs.get(key);
  const x = raw === null ? NaN : Number(raw);
  return Number.isFinite(x) ? clamp(x, lo, hi) : fallback;
};

const page = createPage({ title: 'A thin-lens camera', caption: '' });
const { stage, bar, drag } = page;
stage.duration = 1e6; // nothing here runs on the clock

// ── the diagram, along the axis (x) and across it (y) ────────────────────────
const XI = -5.0; // the image, shown large
const XS = -3.9; // the sensor
const XL = -2.5; // the lens
const XB = 4.8; // the wall
const DEPTH = XL - XS; // lens to sensor
const DB = XB - XL; // lens to wall
const SENSOR_HALF = 0.42;
const NPIX = 32;
const CELL = (2 * SENSOR_HALF) / NPIX;
const K = 33; // points across the lens each pixel averages over
const DRAWN = 9; // of which this many are drawn
const A_MAX = 1.0;
const F_MIN = 1.6;
const F_MAX = DB;
const STRIPE = 0.3;
const NSTRIPE = 6;
const CARD_HALF = (STRIPE * NSTRIPE) / 2;
const CARD_THICK = 0.14;
const BAND = 0.6;
const WALL_THICK = 0.2;
const BOX_HALF = 0.62;
const IMG_HALF = 1.8;
const IMG_CELL = (2 * IMG_HALF) / NPIX;
const IMG_W = 0.32;
const GRIP = 0.16; // the card's grip, this far past its end
const SNAP = 0.08;

const INK = C.bone;
const CARD_INKS = [C.rust, C.ochre] as const;
const WALL_INKS = [C.blue, C.moss] as const;
const linear = (hex: number): [number, number, number] => {
  const c = new THREE.Color(hex); // three converts the hex to linear
  return [c.r, c.g, c.b];
};
const CARD_LIN = CARD_INKS.map(linear);
const WALL_LIN = WALL_INKS.map(linear);

const cardAt = (qs.get('card') ?? '').split(',').map(Number);
const state = {
  /** Distance from the lens to the plane in focus. */
  focus: param('focus', 2.9, F_MIN, F_MAX),
  /** Width the lens is open. */
  aperture: param('aperture', 0.8, 0, A_MAX),
  /** The chosen pixel, counted along the sensor. */
  px: Math.round(param('px', 12, 0, NPIX - 1)),
  /** The card: its distance from the lens, and its centre across the axis. */
  card: {
    x: cardAt.length === 2 && Number.isFinite(cardAt[0]!) ? clamp(cardAt[0]!, 1.2, DB - 0.5) : 5.0,
    y: cardAt.length === 2 && Number.isFinite(cardAt[1]!) ? clamp(cardAt[1]!, -0.8, 1.1) : 0.15,
  },
};

interface Vec { x: number; y: number }
/** Where pixel j sits on the sensor. */
const pixY = (j: number) => -SENSOR_HALF + (j + 0.5) * CELL;
/** The point of the plane in focus that pixel j sees: through the lens's centre. */
const focusPoint = (j: number): Vec => ({ x: XL + state.focus, y: (-pixY(j) * state.focus) / DEPTH });
/** Lens point i of n, evenly across the opening, edges included. */
const lensY = (i: number, n: number) => (n === 1 ? 0 : state.aperture * (i / (n - 1) - 0.5));

interface Hit { x: number; y: number; on: 'card' | 'wall'; ink: 0 | 1 }
/** What the ray from lens point (XL, ya) through F reaches: the card if it is in the way, else the wall. */
function cast(ya: number, F: Vec): Hit {
  const slope = (F.y - ya) / state.focus;
  const yc = ya + slope * state.card.x;
  if (Math.abs(yc - state.card.y) <= CARD_HALF) {
    const i = Math.min(NSTRIPE - 1, Math.floor((yc - (state.card.y - CARD_HALF)) / STRIPE));
    return { x: XL + state.card.x, y: yc, on: 'card', ink: (i % 2) as 0 | 1 };
  }
  const yw = ya + slope * DB;
  const i = Math.floor(yw / BAND);
  return { x: XB, y: yw, on: 'wall', ink: (((i % 2) + 2) % 2) as 0 | 1 };
}
const linOf = (h: Hit) => (h.on === 'card' ? CARD_LIN : WALL_LIN)[h.ink]!;
const inkOf = (h: Hit) => (h.on === 'card' ? CARD_INKS : WALL_INKS)[h.ink]!;

/** Each pixel: the average of what its fan brings back. */
const image = Array.from({ length: NPIX }, () => new THREE.Color());
function read(): void {
  for (let j = 0; j < NPIX; j++) {
    const F = focusPoint(j);
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < K; i++) {
      const c = linOf(cast(lensY(i, K), F));
      r += c[0]; g += c[1]; b += c[2];
    }
    image[j]!.setRGB(r / K, g / K, b / K);
  }
}

// ── drawing ──────────────────────────────────────────────────────────────────
const diagram = new THREE.Group();
stage.add(diagram);
type P3 = [number, number, number];
const blank = (n: number): P3[] => Array.from({ length: n }, () => [0, 0, 0] as P3);
const rect = (w: number, h: number, color: number, z: number) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(color));
  m.position.z = z;
  return m;
};
const disc = (r: number, color: number, z: number) => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), flat(color));
  m.position.z = z;
  return m;
};

// the wall: bands that run on past the edge of the picture
for (let i = -14; i < 14; i++) {
  const m = rect(WALL_THICK, BAND, WALL_INKS[((i % 2) + 2) % 2]!, -0.05);
  m.position.set(XB + WALL_THICK / 2, (i + 0.5) * BAND, -0.05);
  diagram.add(m);
}
// the card, with a grip at one end
const card = new THREE.Group();
for (let i = 0; i < NSTRIPE; i++) {
  const m = rect(CARD_THICK, STRIPE, CARD_INKS[i % 2]!, -0.04);
  m.position.set(CARD_THICK / 2, -CARD_HALF + (i + 0.5) * STRIPE, -0.04);
  card.add(m);
}
card.add(polyline([[CARD_THICK / 2, -CARD_HALF, 0], [CARD_THICK / 2, -CARD_HALF - GRIP, 0]], { color: INK, width: 2 }));
const grip = disc(0.075, INK, 0.07);
grip.position.set(CARD_THICK / 2, -CARD_HALF - GRIP, 0.07);
card.add(grip);
diagram.add(card);

// the camera: a box, the sensor on its back wall, the lens across its front
const box = polyline(blank(6), { color: INK, width: 3 });
const sensor = Array.from({ length: NPIX }, (_, j) => {
  const m = rect(0.14, CELL * 0.94, 0x000000, 0.02);
  m.position.set(XS - 0.07, pixY(j), 0.02);
  return m;
});
const sensorMark = polyline(blank(2), { color: INK, width: 3 });
const lens = polyline(blank(49), { color: C.blue, width: 3 });
const lensTip = disc(0.065, INK, 0.08);
diagram.add(box, ...sensor, sensorMark, lens, lensTip);

// the image, large, the right way up (its top is the top of the scene)
const imageCells = Array.from({ length: NPIX }, (_, i) => {
  const m = rect(IMG_W, IMG_CELL * 1.02, 0x000000, 0.02);
  m.position.set(XI, -IMG_HALF + (i + 0.5) * IMG_CELL, 0.02);
  return m;
});
const imageMark = polyline(blank(5), { color: INK, width: 3 });
imageMark.renderOrder = 5;
diagram.add(...imageCells, imageMark);
diagram.add(polyline(
  [[XI - IMG_W / 2, -IMG_HALF, 0.03], [XI + IMG_W / 2, -IMG_HALF, 0.03], [XI + IMG_W / 2, IMG_HALF, 0.03], [XI - IMG_W / 2, IMG_HALF, 0.03], [XI - IMG_W / 2, -IMG_HALF, 0.03]],
  { color: C.slate, width: 1.5 },
));

// the plane in focus, and the point of it the chosen pixel sees
const plane = polyline(blank(2), { color: C.ochre, width: 2, dashed: true, dashSize: 0.12, gapSize: 0.1, opacity: 0.9 });
const meetRing = disc(0.125, INK, 0.08);
const meet = disc(0.095, C.ochre, 0.09);
diagram.add(plane, meetRing, meet);

// the chosen pixel's fan: sensor -> lens -> what it reaches, in the colour it brings back
const fan = Array.from({ length: DRAWN }, () => {
  const l = polyline(blank(3), { color: INK, width: 2, opacity: 0.9 });
  l.renderOrder = 3;
  return l;
});
// where a ray stopped by the card would have gone on to: the meeting point
const onward = Array.from({ length: DRAWN }, () => polyline(blank(2), { color: C.slate, width: 1, dashed: true, dashSize: 0.06, gapSize: 0.08, opacity: 0.55 }));
// how much of the card or the wall the fan covers
const bracket = polyline(blank(4), { color: INK, width: 3 });
diagram.add(...onward, ...fan, bracket);

// labels sit on the stage, not in the diagram, so they stay upright when it turns
const lab = (text: string) => {
  const t = label(text, { size: 0.17, color: C.ash });
  stage.add(t);
  return t;
};
const L = {
  image: lab('image'),
  sensor: lab('sensor'),
  /** At the bracket: how many stripes the fan covers, or "sharp". */
  readout: label('', { size: 0.2, color: INK }),
};
stage.add(L.readout);

// ── layout: along the screen, or turned a quarter turn on a tall one ─────────
let tall = false;
const toWorld = (x: number, y: number, z = 0): THREE.Vector3 => (tall ? new THREE.Vector3(-y, x, z) : new THREE.Vector3(x, y, z));
const toLocal = (p: { x: number; y: number }): Vec => (tall ? { x: p.y, y: -p.x } : { x: p.x, y: p.y });
type Anchor = { x: 'left' | 'center' | 'right'; y: 'top' | 'middle' | 'bottom' };
function put(t: ReturnType<typeof label>, lx: number, ly: number, dx: number, dy: number, a: Anchor): void {
  const w = toWorld(lx, ly);
  t.position.set(w.x + dx, w.y + dy, 0.2);
  if (t.anchorX !== a.x || t.anchorY !== a.y) {
    t.anchorX = a.x;
    t.anchorY = a.y;
    t.sync();
  }
}
function sizeLabels(): void {
  const k = tall ? 1.45 : 1;
  for (const [name, t] of Object.entries(L)) {
    const s = (name === 'readout' ? 0.2 : 0.17) * k;
    if (t.fontSize !== s) {
      t.fontSize = s;
      t.sync();
    }
  }
}

// ── everything that depends on the state ─────────────────────────────────────
interface Drawn { a: Vec; hit: Hit }
let drawnFan: Drawn[] = [];
let spread = { on: 'card' as 'card' | 'wall', width: 0, stripes: 0, at: 0 };

function redraw(): void {
  read();
  const { focus, aperture, px } = state;
  const pinhole = aperture < 0.005;
  const F = focusPoint(px);

  // the card
  card.position.set(XL + state.card.x, state.card.y, 0);

  // the camera
  const gap = Math.max(aperture / 2, 0.02);
  const back = XS - 0.16;
  setPolyline(box, [[XL, gap, 0.01], [XL, BOX_HALF, 0.01], [back, BOX_HALF, 0.01], [back, -BOX_HALF, 0.01], [XL, -BOX_HALF, 0.01], [XL, -gap, 0.01]]);
  lens.visible = !pinhole;
  setPolyline(lens, Array.from({ length: 49 }, (_, i) => {
    const th = (2 * Math.PI * i) / 48;
    return [XL + 0.07 * Math.cos(th), Math.max(aperture / 2, 0.01) * Math.sin(th), 0.05] as P3;
  }));
  lensTip.position.set(XL, aperture / 2, 0.08);
  for (let j = 0; j < NPIX; j++) {
    (sensor[j]!.material as THREE.MeshBasicMaterial).color.copy(image[j]!);
    (imageCells[NPIX - 1 - j]!.material as THREE.MeshBasicMaterial).color.copy(image[j]!);
  }
  setPolyline(sensorMark, [[XS - 0.3, pixY(px), 0.04], [XS - 0.16, pixY(px), 0.04]]);
  {
    const y = -IMG_HALF + (NPIX - 1 - px + 0.5) * IMG_CELL;
    const h = IMG_CELL / 2 + 0.015, w = IMG_W / 2 + 0.03;
    setPolyline(imageMark, [[XI - w, y - h, 0.06], [XI + w, y - h, 0.06], [XI + w, y + h, 0.06], [XI - w, y + h, 0.06], [XI - w, y - h, 0.06]]);
  }

  // the plane in focus and the meeting point
  setPolyline(plane, [[XL + focus, -2.0, 0.01], [XL + focus, 2.0, 0.01]]);
  plane.computeLineDistances();
  // a pinhole has no plane in focus: everything is
  plane.visible = !pinhole;
  meet.position.set(F.x, F.y, 0.09);
  meetRing.position.set(F.x, F.y, 0.08);

  // the fan
  const n = pinhole ? 1 : DRAWN;
  drawnFan = [];
  for (let k = 0; k < DRAWN; k++) {
    const line = fan[k]!, more = onward[k]!;
    line.visible = k < n;
    more.visible = false;
    if (k >= n) continue;
    const ya = lensY(k, n);
    const hit = cast(ya, F);
    drawnFan.push({ a: { x: XL, y: ya }, hit });
    setPolyline(line, [[XS, pixY(px), 0.03], [XL, ya, 0.03], [hit.x, hit.y, 0.03]]);
    (line.material as unknown as { color: THREE.Color }).color.setHex(inkOf(hit));
    if (!pinhole && hit.x < F.x - 1e-6) {
      more.visible = true;
      setPolyline(more, [[hit.x + (hit.on === 'card' ? CARD_THICK : WALL_THICK), hit.y + ((F.y - hit.y) * (hit.on === 'card' ? CARD_THICK : WALL_THICK)) / (F.x - hit.x), 0.02], [F.x, F.y, 0.02]]);
      more.computeLineDistances();
    }
  }

  // how much the fan covers of what its middle ray reaches
  const chief = cast(0, F);
  const d = chief.x - XL;
  const width = (aperture * Math.abs(focus - d)) / focus;
  const unit = chief.on === 'card' ? STRIPE : BAND;
  spread = { on: chief.on, width, stripes: width / unit, at: d };
  const bx = chief.x + (chief.on === 'card' ? CARD_THICK : WALL_THICK) + 0.1;
  // sharp: the fan covers less than half of what one pixel takes in at that distance
  const sharp = width < (0.5 * CELL * d) / DEPTH;
  bracket.visible = !sharp;
  setPolyline(bracket, [[bx - 0.07, chief.y - width / 2, 0.04], [bx, chief.y - width / 2, 0.04], [bx, chief.y + width / 2, 0.04], [bx - 0.07, chief.y + width / 2, 0.04]]);

  // the figure, at the bracket: just past its end, behind the card or the wall
  setText(L.readout, sharp ? 'sharp' : `${spread.stripes.toFixed(1)} stripes`);
  if (tall) put(L.readout, bx, chief.y, 0, 0.09, { x: 'center', y: 'bottom' });
  else put(L.readout, bx - 0.07, chief.y + width / 2, 0, 0.07, { x: 'left', y: 'bottom' });
}

function layout(aspect: number): void {
  tall = isTall(aspect);
  diagram.rotation.z = tall ? Math.PI / 2 : 0;
  // the box the camera keeps in view; its top leaves room for the site's title
  const f = tall ? { x0: -2.5, x1: 2.5, y0: -5.7, y1: 6.45 } : { x0: -5.65, x1: 6.2, y0: -2.45, y1: 3.0 };
  const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
  stage.camera.position.set(cx, cy, 10);
  stage.camera.lookAt(cx, cy, 0);
  stage.setContent((f.x1 - f.x0) / 2, (f.y1 - f.y0) / 2);
  sizeLabels();
  if (tall) {
    put(L.image, XI - IMG_W / 2, 0, 0, -0.12, { x: 'center', y: 'top' });
    put(L.sensor, XS - 0.05, -BOX_HALF, 0.12, 0, { x: 'left', y: 'middle' });
  } else {
    put(L.image, XI, -IMG_HALF, 0, -0.1, { x: 'center', y: 'top' });
    put(L.sensor, XS - 0.05, -BOX_HALF, 0, -0.1, { x: 'center', y: 'top' });
  }
  redraw();
}

// ── controls ─────────────────────────────────────────────────────────────────
/** Focus lands exactly on the card or the wall when it comes close. */
const snapFocus = (f: number, within = SNAP) => (Math.abs(f - state.card.x) < within ? state.card.x : Math.abs(f - DB) < within ? DB : f);
const focusCtl = bar.slider('focus', { min: F_MIN, max: F_MAX, step: 0.01, value: state.focus }, (x) => {
  state.focus = clamp(snapFocus(x, 0.03), F_MIN, F_MAX);
  redraw();
});
bar.sep();
const apertureCtl = bar.slider('aperture', { min: 0, max: A_MAX, step: 0.01, value: state.aperture, format: (x) => (x < 0.005 ? 'pinhole' : '') }, (x) => {
  state.aperture = x;
  redraw();
});

// the meeting point: along the axis it sets the focus, across it chooses the pixel
drag.add({
  get: () => {
    const F = focusPoint(state.px);
    return toWorld(F.x, F.y);
  },
  set: (p) => {
    const q = toLocal(p);
    state.focus = clamp(snapFocus(q.x - XL), F_MIN, F_MAX);
    state.px = Math.round(clamp(((-q.y * DEPTH) / state.focus + SENSOR_HALF) / CELL - 0.5, 0, NPIX - 1));
    focusCtl.show(state.focus);
    redraw();
  },
  pick: 30,
});
// the lens's edge: how wide it is open
drag.add({
  get: () => toWorld(XL, state.aperture / 2),
  set: (p) => {
    state.aperture = clamp(2 * toLocal(p).y, 0, A_MAX);
    apertureCtl.show(state.aperture);
    redraw();
  },
  pick: 26,
});
// the card, by its middle or by its grip
for (const off of [0, -CARD_HALF - GRIP]) {
  drag.add({
    get: () => toWorld(XL + state.card.x + CARD_THICK / 2, state.card.y + off),
    set: (p) => {
      const q = toLocal(p);
      const x = clamp(q.x - XL - CARD_THICK / 2, 1.2, DB - 0.5);
      state.card.x = Math.abs(x - state.focus) < SNAP ? state.focus : x;
      state.card.y = clamp(q.y - off, -0.8, 1.1);
      redraw();
    },
    pick: off === 0 ? 34 : 26,
  });
}

// a pixel can be chosen on the image, or on the sensor itself
const canvas = stage.canvas;
const pointerLocal = (e: PointerEvent): Vec => {
  const r = canvas.getBoundingClientRect();
  const w = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0).unproject(stage.camera);
  return toLocal(w);
};
const stripAt = (q: Vec): 'image' | 'sensor' | null =>
  Math.abs(q.x - XI) < IMG_W / 2 + 0.2 && Math.abs(q.y) < IMG_HALF + 0.1 ? 'image' : q.x > XS - 0.4 && q.x < XS + 0.3 && Math.abs(q.y) < SENSOR_HALF + 0.1 ? 'sensor' : null;
let scrub: 'image' | 'sensor' | null = null;
function choose(q: Vec): void {
  const j = scrub === 'image' ? NPIX - 1 - Math.floor((q.y + IMG_HALF) / IMG_CELL) : Math.floor((q.y + SENSOR_HALF) / CELL);
  const px = clamp(j, 0, NPIX - 1);
  if (px === state.px) return;
  state.px = px;
  redraw();
}
canvas.addEventListener('pointerdown', (e) => {
  if (drag.dragging) return;
  const q = pointerLocal(e);
  scrub = stripAt(q);
  if (!scrub) return;
  canvas.setPointerCapture(e.pointerId);
  choose(q);
});
canvas.addEventListener('pointermove', (e) => {
  const q = pointerLocal(e);
  if (scrub) choose(q);
  else if (!drag.dragging && !canvas.style.cursor && stripAt(q)) canvas.style.cursor = 'pointer';
});
const endScrub = () => (scrub = null);
canvas.addEventListener('pointerup', endScrub);
canvas.addEventListener('pointercancel', endScrub);

page.onLayout(layout);
stage.start();

// for checking from the console
(window as unknown as { __demo: unknown }).__demo = {
  state,
  get tall() { return tall; },
  get spread() { return spread; },
  get meet() { return focusPoint(state.px); },
  /** Each drawn ray: its lens point, where it lands, and where its line crosses the plane in focus. */
  get fan() {
    return drawnFan.map(({ a, hit }) => ({ a, hit, atFocus: a.y + ((hit.y - a.y) * state.focus) / (hit.x - a.x) }));
  },
  get image() { return image.map((c) => c.getHexString()); },
  /** Pixels that hold one ink exactly, not a mixture. */
  get unmixed() {
    const inks = [...CARD_INKS, ...WALL_INKS].map((h) => new THREE.Color(h).getHexString());
    return image.filter((c) => inks.includes(c.getHexString())).length;
  },
  set(part: Partial<{ focus: number; aperture: number; px: number; cardX: number; cardY: number }>) {
    if (part.focus !== undefined) state.focus = clamp(part.focus, F_MIN, F_MAX);
    if (part.aperture !== undefined) state.aperture = clamp(part.aperture, 0, A_MAX);
    if (part.px !== undefined) state.px = clamp(Math.round(part.px), 0, NPIX - 1);
    if (part.cardX !== undefined) state.card.x = part.cardX;
    if (part.cardY !== undefined) state.card.y = part.cardY;
    focusCtl.show(state.focus);
    apertureCtl.show(state.aperture);
    redraw();
  },
  toWorld: (x: number, y: number) => toWorld(x, y).toArray(),
};
