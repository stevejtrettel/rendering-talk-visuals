/**
 * Builds each gallery demo in gallery-part1/<slug>/ into a self-contained,
 * portable folder gallery-part1/dist/<slug>/ (relative paths, base './').
 *
 *   node gallery-part1/build.mjs            all demos
 *   node gallery-part1/build.mjs shading    one
 *
 * One vite build per demo, so each folder carries its own chunks and can be
 * copied anywhere on its own. The repo's vite config is NOT loaded (it would
 * pull in every talk demo); the '@' alias is restated, and a small resolver
 * swaps four src/ modules for the gallery's versions:
 *
 *   src/style.ts    -> _shell/style.ts     the site's paper palette
 *   src/stage.ts    -> _shell/stage.ts     fill-the-box stage (from stash@{0})
 *   src/index.ts    -> _shell/barrel.ts    palette + stage, no lil-gui
 *   src/beamroom.ts -> _shell/beamroom.ts  reads the slim baked beamroom-eq.bin
 *
 * so the talk's shared modules draw in the site's colours without being edited.
 * Demos that read the beam room get _data/beamroom-eq.bin copied beside their
 * index.html (bake it first: node gallery-part1/_shell/bake.mjs).
 */
import { build } from 'vite';
import { existsSync, readdirSync, copyFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SRC = path.join(ROOT, 'src');
const SHELL = path.join(HERE, '_shell');
const OUT = path.join(HERE, 'dist');
const DATA = path.join(HERE, '_data', 'beamroom-eq.bin');

const SWAP = new Map([
  [path.join(SRC, 'style.ts'), path.join(SHELL, 'style.ts')],
  [path.join(SRC, 'stage.ts'), path.join(SHELL, 'stage.ts')],
  [path.join(SRC, 'index.ts'), path.join(SHELL, 'barrel.ts')],
  [path.join(SRC, 'beamroom.ts'), path.join(SHELL, 'beamroom.ts')],
]);
const swap = {
  name: 'gallery-swap',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    if (!importer) return null;
    const r = await this.resolve(source, importer, { ...options, skipSelf: true });
    if (r && SWAP.has(r.id)) return SWAP.get(r.id);
    return null;
  },
};

const only = process.argv.slice(2);
const demos = readdirSync(HERE).filter(
  (d) => !d.startsWith('_') && d !== 'dist' && existsSync(path.join(HERE, d, 'index.html')) && (!only.length || only.includes(d)),
);

for (const slug of demos) {
  const out = path.join(OUT, slug);
  rmSync(out, { recursive: true, force: true });
  await build({
    root: path.join(HERE, slug),
    base: './',
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    resolve: { alias: [{ find: /^@$/, replacement: path.join(SRC, 'index.ts') }, { find: /^@\//, replacement: SRC + '/' }] },
    plugins: [swap],
    build: { outDir: out, emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 },
  });
  const usesRoom = readdirSync(path.join(out, 'assets')).some((f) => f.endsWith('.js') && /beamroom-eq\.bin/.test(String(readFileSyncSafe(path.join(out, 'assets', f)))));
  if (usesRoom) {
    if (!existsSync(DATA)) throw new Error(`missing ${DATA}: run node gallery-part1/_shell/bake.mjs`);
    copyFileSync(DATA, path.join(out, 'beamroom-eq.bin'));
  }
  const size = du(out);
  console.log(`✓ ${slug.padEnd(24)} ${(size / 1e6).toFixed(2)} MB${usesRoom ? '  (+ beamroom-eq.bin)' : ''}`);
}

import { readFileSync } from 'node:fs';
function readFileSyncSafe(f) {
  try {
    return readFileSync(f, 'utf8');
  } catch {
    return '';
  }
}
function du(p) {
  const s = statSync(p);
  if (!s.isDirectory()) return s.size;
  return readdirSync(p).reduce((a, f) => a + du(path.join(p, f)), 0);
}
