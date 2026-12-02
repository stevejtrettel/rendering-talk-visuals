/**
 * Shading, the old way: what a rasterizer computes at one point of a surface.
 *
 * Gallery build of the talk's cos-theta and phong-highlight (demos/, Steve
 * 2026-11-03), one figure with both numbers. A surface seen edge-on, a point
 * on it, its unit normal n, the unit vector l to the sun.
 *
 *   diffuse:   n . l = cos theta, drawn as what a dot product is: the
 *              projection of l onto n. The pass paints max(0, cos theta).
 *   highlight: R = 2 (n . l) n - l, where a mirror would send the sunlight; v
 *              to the eye. The pass paints max(0, R . v)^k, k the shininess,
 *              which stays near 1 only in a narrow cone about R (0 when the
 *              sun is behind the surface).
 *
 * Opens on the diffuse number with the sun sweeping; in highlight the eye
 * sweeps through R. Dragging the sun or the eye stops the sweep.
 */

import * as THREE from 'three';
import { C, flat } from '../_shell/style';
import { createPage, isTall } from '../_shell/house';
import { polyline, setPolyline } from '@/lines';
import { label, setText } from '@/text';

const page = createPage({
  title: 'Shading, the old way',
  caption: 'A rasterizer’s brightness is a dot product. Drag the sun, or the eye.',
});
const { stage, bar, drag } = page;
stage.duration = 16;

// --- Figure spec (local to the figure group: the point at the origin) ------
const L = 1.95; // n, l, R and v, drawn at this length (all unit vectors)
const AWAY = 2.75; // the sun's and the eye's distance from the point
const SURFACE = [-2.6, 2.6];
const ARC_COS = 0.62;
const ARC_PHONG = 0.85;
type Mode = 'diffuse' | 'highlight';
const state = { mode: 'diffuse' as Mode, sun: 35, eye: 20, sweep: true, k: 30 };

const fig = new THREE.Group();
const read = new THREE.Group();
stage.add(fig, read);

const v3 = (p: THREE.Vector2, z = 0): [number, number, number] => [p.x, p.y, z];
const rad = (d: number) => (d * Math.PI) / 180;
const at = (deg: number, r: number) => new THREE.Vector2(r * Math.sin(rad(deg)), r * Math.cos(rad(deg)));
const O = new THREE.Vector2(0, 0);

function arrowHead(color: number): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.24, 0.1, 0, -0.24, -0.1, 0], 3));
  return new THREE.Mesh(g, flat(color));
}
function arrow(color: number, dashed = false) {
  const line = polyline([[0, 0, 0], [0, 1, 0]], { color, width: 4.5, ...(dashed ? { dashed: true, dashSize: 0.12, gapSize: 0.08 } : {}) });
  const head = arrowHead(color);
  fig.add(line, head);
  return (deg: number, z = 0.2, shown = true) => {
    const tip = at(deg, L);
    setPolyline(line, [v3(O, z), v3(at(deg, L - 0.2), z)]);
    if (dashed) line.computeLineDistances();
    head.position.set(tip.x, tip.y, z + 0.1);
    head.rotation.z = Math.atan2(tip.y, tip.x);
    line.visible = head.visible = shown;
  };
}
/** A name beside a unit vector's tip: clockwise of it (side 1) or anticlockwise (-1). */
function nameAt(t: THREE.Object3D, deg: number, side = Math.sign(Math.sin(rad(deg))) || 1, r = 0.3) {
  const tip = at(deg, L);
  t.position.set(tip.x + r * side * Math.cos(rad(deg)), tip.y - r * side * Math.sin(rad(deg)), 0);
}

// The surface and its point.
fig.add(polyline([[SURFACE[0]!, 0, 0], [SURFACE[1]!, 0, 0]], { color: C.moss, width: 8 }));
const dot = new THREE.Mesh(new THREE.CircleGeometry(0.075, 32), flat(C.bone));
dot.position.z = 0.5;
fig.add(dot);

// The sun.
const sun = new THREE.Group();
sun.add(new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), flat(C.ochre, { transparent: true, opacity: 0.14 })));
sun.add(new THREE.Mesh(new THREE.CircleGeometry(0.4, 48), flat(C.ochre, { transparent: true, opacity: 0.26 })));
sun.add(new THREE.Mesh(new THREE.CircleGeometry(0.26, 48), flat(C.ochre)));
fig.add(sun);
const sunlight = polyline([[0, 0, 0], [0, 1, 0]], { color: C.ochre, width: 2, opacity: 0.45 });
fig.add(sunlight);

// The eye: an almond and its pupil, looking at the point.
const eye = new THREE.Group();
{
  const almond: [number, number, number][] = [];
  for (let i = 0; i <= 48; i++) {
    const s = (i / 48) * 2 * Math.PI;
    almond.push([0.42 * Math.cos(s), 0.2 * Math.sin(s) * Math.abs(Math.sin(s)) ** 0.2, 0]);
  }
  eye.add(polyline(almond, { color: C.blue, width: 3.5 }));
  eye.add(new THREE.Mesh(new THREE.CircleGeometry(0.15, 32), flat(C.blue)));
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.065, 24), flat(0x111111));
  pupil.position.z = 0.01;
  eye.add(pupil);
}
fig.add(eye);

// An angle wedge with its arc and name, reused for theta (n to l) and alpha (R to v).
const ARC_STEPS = 48;
function makeAngle(color: number, name: string) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((ARC_STEPS + 2) * 3), 3));
  g.setIndex(Array.from({ length: ARC_STEPS }, (_, i) => [0, i + 1, i + 2]).flat());
  const wedge = new THREE.Mesh(g, flat(color, { transparent: true, opacity: 0.2, side: THREE.DoubleSide }));
  const arc = polyline(Array.from({ length: ARC_STEPS + 1 }, () => [0, 0, 0] as [number, number, number]), { color, width: 2.5 });
  const text = label(name, { size: 0.3, color, anchorX: 'center', anchorY: 'middle' });
  fig.add(wedge, arc, text);
  return (from: number, to: number, r: number, shown: boolean) => {
    wedge.visible = arc.visible = shown;
    text.visible = shown && Math.abs(to - from) > 10;
    if (!shown) return;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, 0, 0, -0.1);
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= ARC_STEPS; i++) {
      const q = at(from + ((to - from) * i) / ARC_STEPS, r);
      pos.setXYZ(i + 1, q.x, q.y, -0.1);
      pts.push(v3(q, -0.1));
    }
    pos.needsUpdate = true;
    setPolyline(arc, pts);
    const mid = at((from + to) / 2, r + 0.25);
    text.position.set(mid.x, mid.y, 0);
  };
}
const theta = makeAngle(C.ochre, 'θ');
const alpha = makeAngle(C.blue, 'α');

// The projection of l onto n (diffuse).
const drop = polyline([[0, 0, 0], [1, 0, 0]], { color: C.slate, width: 2, dashed: true, dashSize: 0.09, gapSize: 0.07 });
const proj = polyline([[0, 0, 0], [0, 1, 0]], { color: C.ochre, width: 9 });
const footTick = polyline([[0, 0, 0], [1, 0, 0]], { color: C.ochre, width: 3 });
const cosLabel = label('cos θ', { size: 0.24, color: C.ochre, anchorY: 'middle' });
fig.add(drop, proj, footTick, cosLabel);

// n, l, R, v.
const nArrow = arrow(C.bone);
const lArrow = arrow(C.ochre);
const rArrow = arrow(C.ochre, true);
const vArrow = arrow(C.blue);
const nLabel = label('n', { size: 0.3, color: C.bone, anchorX: 'center', anchorY: 'bottom', position: [0, L + 0.08, 0] });
const lLabel = label('l', { size: 0.3, color: C.ochre, anchorX: 'center', anchorY: 'middle' });
const rLabel = label('R', { size: 0.3, color: C.ochre, anchorX: 'center', anchorY: 'middle' });
const vLabel = label('v', { size: 0.3, color: C.blue, anchorX: 'center', anchorY: 'middle' });
fig.add(nLabel, lLabel, rLabel, vLabel);
nArrow(0);

// --- The readout and the grey the pass paints --------------------------------
const line1 = label('', { size: 0.3, color: C.bone, anchorX: 'left', anchorY: 'bottom' });
const value1 = label('', { size: 0.42, color: C.bone, anchorX: 'left', anchorY: 'top' });
const line2 = label('', { size: 0.3, color: C.bone, anchorX: 'left', anchorY: 'bottom' });
const value2 = label('', { size: 0.42, color: C.bone, anchorX: 'left', anchorY: 'top' });
const power = label('', { size: 0.19, color: C.bone, anchorX: 'left', anchorY: 'bottom' });
read.add(line1, value1, line2, value2, power);
const SW = 1.1;
const swatch = new THREE.Mesh(new THREE.PlaneGeometry(SW, SW), new THREE.MeshBasicMaterial({ color: 0x000000 }));
const swatchEdge = polyline(
  [[-SW / 2, -SW / 2, 0.01], [SW / 2, -SW / 2, 0.01], [SW / 2, SW / 2, 0.01], [-SW / 2, SW / 2, 0.01], [-SW / 2, -SW / 2, 0.01]],
  { color: C.slate, width: 2 },
);
const swatchLabel = label('the pixel', { size: 0.2, color: C.ash, anchorX: 'center', anchorY: 'top', position: [0, -SW / 2 - 0.1, 0] });
const swatchG = new THREE.Group();
swatchG.add(swatch, swatchEdge, swatchLabel);
read.add(swatchG);

/** Lay out the readout: text above the swatch (beside the figure), or text beside it (under the figure). */
function placeReadout(stacked: boolean): void {
  // Text block: line1 at y=0 baseline-ish, value under it; line2 1.05 lower.
  line1.position.set(0, 0, 0);
  value1.position.set(0, -0.1, 0);
  line2.position.set(0, -1.2, 0);
  value2.position.set(0, -1.3, 0);
  if (stacked) swatchG.position.set(1.2, -2.7, 0);
  else swatchG.position.set(3.6, -1.0, 0);
}

// --- Layout --------------------------------------------------------------------
// The figure spans x in [-2.8, 2.8] and y in [-0.2, 3.4] about its point; the
// readout ~2.6 wide. Wide: side by side. Tall: the readout under the figure.
page.onLayout((aspect) => {
  if (isTall(aspect)) {
    placeReadout(false);
    fig.position.set(0, -0.35, 0);
    read.position.set(-2.4, -1.25, 0);
    stage.setContent(3.1, 3.1);
  } else {
    placeReadout(true);
    fig.position.set(-2.0, -1.55, 0);
    read.position.set(2.0, 1.25, 0);
    stage.setContent(4.9, 2.45);
  }
});

// --- Controls ----------------------------------------------------------------------
const modeCtl = bar.chips<Mode>(['diffuse', 'highlight'], state.mode, (m) => {
  state.mode = m;
  state.sweep = true;
  sweepCtl.show(true);
  expCtl.el.style.display = m === 'highlight' ? '' : 'none';
  shown = '';
});
bar.sep();
const sweepCtl = bar.toggle('sweep', true, (on) => {
  state.sweep = on;
  if (!on) freeze();
});
const expCtl = bar.slider('shininess', { min: 1, max: 120, step: 1, value: state.k, format: (v) => `k = ${v}` }, (v) => {
  state.k = v;
  shown = '';
});
expCtl.el.style.display = 'none';
void modeCtl;

const sunSweep = (t: number) => 78 * Math.sin((2 * Math.PI * t) / stage.duration);
const eyeSweep = (t: number) => 30 + 45 * Math.sin((2 * Math.PI * t) / stage.duration);
const sunAngle = (t: number) => (state.sweep && state.mode === 'diffuse' ? sunSweep(t) : state.sun);
const eyeAngle = (t: number) => (state.sweep && state.mode === 'highlight' ? eyeSweep(t) : state.eye);
/** Stop the sweep where it is. */
function freeze(): void {
  state.sun = Math.round(sunAngle(stage.t));
  state.eye = Math.round(eyeAngle(stage.t));
  state.sweep = false;
  sweepCtl.show(false);
}
const clampDeg = (d: number) => Math.round(Math.max(-100, Math.min(100, d)));
const angleOf = (p: THREE.Vector3) => clampDeg((Math.atan2(p.x - fig.position.x, p.y - fig.position.y) * 180) / Math.PI);
drag.add({
  get: () => sun.getWorldPosition(new THREE.Vector3()),
  set: (p) => {
    if (state.sweep) freeze();
    state.sun = angleOf(p);
  },
  pick: 34,
});
drag.add({
  get: () => eye.getWorldPosition(new THREE.Vector3()),
  set: (p) => {
    if (state.sweep) freeze();
    state.eye = angleOf(p);
  },
  enabled: () => state.mode === 'highlight',
  pick: 34,
});

// --- Each frame ------------------------------------------------------------------
const fmt = (x: number) => (x < -0.005 ? `−${(-x).toFixed(2)}` : Math.abs(x).toFixed(2));
let shown = '';
stage.frame((t) => {
  const phong = state.mode === 'highlight';
  const sunDeg = sunAngle(t);
  const eyeDeg = eyeAngle(t);
  const dir = at(sunDeg, 1);
  const cos = dir.y;
  const lit = cos > 0;

  const sp = at(sunDeg, AWAY);
  sun.position.set(sp.x, sp.y, 0.1);
  setPolyline(sunlight, [v3(at(sunDeg, L + 0.15)), v3(at(sunDeg, AWAY - 0.3))]);
  lArrow(sunDeg);
  nameAt(lLabel, sunDeg);

  // Diffuse: the angle theta and the projection.
  theta(0, sunDeg, ARC_COS, !phong);
  const foot = new THREE.Vector2(0, L * cos);
  const tip = at(sunDeg, L);
  const tone = lit ? C.ochre : C.rust;
  drop.visible = proj.visible = footTick.visible = !phong;
  cosLabel.visible = !phong && Math.abs(cos) > 0.12;
  if (!phong) {
    setPolyline(drop, [v3(tip, 0.05), v3(foot, 0.05)]);
    drop.computeLineDistances();
    setPolyline(proj, [v3(O, 0.15), v3(foot, 0.15)]);
    setPolyline(footTick, [[-0.13, foot.y, 0.15], [0.13, foot.y, 0.15]]);
    for (const o of [proj, footTick]) (o.material as unknown as { color: THREE.Color }).color.setHex(tone);
    const side = Math.sign(dir.x) || 1;
    cosLabel.color = tone;
    cosLabel.anchorX = side > 0 ? 'right' : 'left';
    cosLabel.position.set(-0.2 * side, (L * cos) / 2, 0);
  }

  // Highlight: R, the eye, alpha.
  const rDeg = -sunDeg;
  eye.visible = phong;
  rArrow(rDeg, 0.25, phong && lit);
  vArrow(eyeDeg, 0.3, phong);
  rLabel.visible = phong && lit;
  vLabel.visible = phong;
  if (phong) {
    const apart = eyeDeg >= rDeg ? 1 : -1;
    nameAt(rLabel, rDeg, -apart);
    nameAt(vLabel, eyeDeg, apart);
    const ep = at(eyeDeg, AWAY);
    eye.position.set(ep.x, ep.y, 0.1);
    eye.rotation.z = Math.atan2(ep.y, ep.x) + Math.PI / 2;
  }
  alpha(rDeg, eyeDeg, ARC_PHONG, phong && lit);

  // The numbers and the grey.
  const rv = Math.cos(rad(eyeDeg - rDeg));
  const hi = lit ? Math.max(0, rv) ** state.k : 0;
  const b = phong ? hi : Math.max(0, cos);
  (swatch.material as THREE.MeshBasicMaterial).color.setRGB(b, b, b, THREE.SRGBColorSpace);
  const text = `${state.mode} ${fmt(cos)} ${fmt(rv)} ${fmt(hi)} ${state.k}`;
  if (text !== shown) {
    shown = text;
    if (!phong) {
      setText(line1, 'n · l  =  cos θ');
      setText(value1, `=  ${fmt(cos)}`);
      setText(line2, 'max(0, cos θ)');
      setText(value2, `=  ${fmt(Math.max(0, cos))}`);
      power.visible = false;
    } else {
      setText(line1, 'R · v  =  cos α');
      setText(value1, `=  ${fmt(rv)}`);
      setText(line2, '(R · v)');
      setText(value2, `=  ${fmt(hi)}`);
      setText(power, String(state.k));
    }
  }
  // The exponent, a superscript after "(R · v)" once troika has laid it out.
  if (phong) {
    const bounds = (line2 as unknown as { textRenderInfo?: { blockBounds: number[] } }).textRenderInfo?.blockBounds;
    if (bounds && line2.text === '(R · v)') {
      power.position.set(line2.position.x + bounds[2]! + 0.03, line2.position.y + 0.17, 0);
      power.visible = true;
    }
  }
});

stage.start();
