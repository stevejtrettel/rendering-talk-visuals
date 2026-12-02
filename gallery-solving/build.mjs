/**
 * Builds the gallery pages in gallery-solving/<slug>/main.ts, each into its own
 * portable folder gallery-solving/dist/<slug>/ (relative paths, base './',
 * nothing shared between folders), and copies in the data files a page reads.
 *
 *   node gallery-solving/build.mjs              all pages
 *   node gallery-solving/build.mjs light-series one page
 *
 * Data: the beam room's light (beamroom.bin) is baked here with the repo's own
 * tracer (src/beamtrace.ts) and copied next to each page that reads it, so
 * src/beamroom.ts's fetch of new URL('beamroom.bin', document.baseURI) finds it
 * beside index.html (the dist-web snag: there it 404'd and fell back to a live
 * trace). Pages may also produce their own data with a bake.mjs in their folder
 * that writes into dist/<slug>/.
 */

import { build } from 'vite';
import { build as esbuild } from 'esbuild';
import { readdirSync, readFileSync, existsSync, writeFileSync, rmSync, mkdirSync, copyFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CACHE = path.join(HERE, '.cache');
const OUT = path.join(HERE, 'dist');
mkdirSync(CACHE, { recursive: true });

const only = process.argv.slice(2);
const slugs = readdirSync(HERE, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('.') && e.name !== 'dist')
  .filter((e) => existsSync(path.join(HERE, e.name, 'main.ts')))
  .map((e) => e.name)
  .filter((n) => !only.length || only.includes(n));

/** Bundle a repo TS module for node and import it. */
async function nodeImport(entry, name) {
  const out = path.join(CACHE, `${name}.mjs`);
  await esbuild({ entryPoints: [path.join(ROOT, entry)], bundle: true, format: 'esm', platform: 'node', outfile: out, tsconfig: path.join(ROOT, 'tsconfig.json'), logLevel: 'warning', alias: { '@': path.join(ROOT, 'src') } });
  return import(pathToFileURL(out).href + `?${Date.now()}`);
}

let beamroomBin = null;
async function beamroom() {
  if (beamroomBin) return beamroomBin;
  const file = path.join(CACHE, 'beamroom.bin');
  const src = path.join(ROOT, 'src/beamtrace.ts');
  if (!existsSync(file) || statSync(file).mtimeMs < statSync(src).mtimeMs) {
    const { traceRoom, pack } = await nodeImport('src/beamtrace.ts', 'beamtrace');
    const t0 = Date.now();
    writeFileSync(file, Buffer.from(pack(traceRoom())));
    console.log(`beamroom.bin traced in ${Date.now() - t0} ms`);
  }
  return (beamroomBin = file);
}

/**
 * beamroom.bin made small for the web: the Float32 section rounded to 8 bits
 * of mantissa (0.4%, far below what the tone-mapped, blurred pictures show),
 * byte-planes split (all the exponents together, ...), gzipped: 7.5 MB → about
 * 2 MB. _shell/beamroom-data.ts undoes it in the page.
 */
const HEAD_BYTES = 24 + 8 * 9; // six Uint32, then POWER_N (BOUNCES + 1 Float64)
function squeeze(bin) {
  const n = (bin.length - HEAD_BYTES) / 4;
  const f = new Uint32Array(n);
  Buffer.from(bin.subarray(HEAD_BYTES)).copy(Buffer.from(f.buffer));
  for (let i = 0; i < n; i++) f[i] = (f[i] + (1 << 14)) & ~((1 << 15) - 1);
  const bytes = new Uint8Array(f.buffer);
  const planes = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) planes[k * n + i] = bytes[i * 4 + k];
  return gzipSync(Buffer.concat([bin.subarray(0, HEAD_BYTES), planes]), { level: 9 });
}

/** Does the page's source (or a module of its folder/shell) import beamroom? */
function readsBeamroom(slug) {
  const dir = path.join(HERE, slug);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
  return files.some((f) => /from '@\/beamroom'|_shell\/beamroom-data/.test(readFileSync(path.join(dir, f), 'utf8')));
}

const pageHtml = (title) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${title}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <style>html, body { margin: 0; height: 100%; background: #f7f5f0; overflow: hidden; }</style>
</head>
<body>
  <script type="module" src="./main.ts"></script>
</body>
</html>
`;

for (const slug of slugs) {
  const dir = path.join(HERE, slug);
  const html = path.join(dir, 'index.html');
  const titleMatch = /title:\s*'([^']*)'/.exec(readFileSync(path.join(dir, 'main.ts'), 'utf8'));
  writeFileSync(html, pageHtml(titleMatch?.[1] ?? slug));
  const outDir = path.join(OUT, slug);
  try {
    await build({
      root: dir,
      base: './',
      configFile: false,
      publicDir: false,
      logLevel: 'warn',
      resolve: { alias: { '@': path.join(ROOT, 'src') } },
      build: { outDir, emptyOutDir: true, minify: !process.env.NOMIN, chunkSizeWarningLimit: 4000, target: 'es2022', assetsInlineLimit: 0 },
      worker: { format: 'es' },
    });
  } finally {
    rmSync(html, { force: true });
  }
  if (readsBeamroom(slug)) writeFileSync(path.join(outDir, 'beamroom.bin.gz'), squeeze(readFileSync(await beamroom())));
  const bake = path.join(dir, 'bake.mjs');
  if (existsSync(bake)) {
    const mod = await import(pathToFileURL(bake).href + `?${Date.now()}`);
    await mod.default({ ROOT, CACHE, outDir, nodeImport });
  }
  const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? size(path.join(d, e.name)) : statSync(path.join(d, e.name)).size), 0);
  console.log(`✓ ${slug}  ${(size(outDir) / 1e6).toFixed(2)} MB  → ${path.relative(ROOT, outDir)}/`);
}
