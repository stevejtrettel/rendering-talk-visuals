/**
 * Builds the interactive demos in `web/` into a static site.
 *
 *   node scripts/build-web.mjs           → dist-web/, base from BASE or /<repo>/
 *   BASE=/ node scripts/build-web.mjs    → for a root-hosted deploy
 *
 * Separate from `build-all.mjs` on purpose, and not a fork of it. That script
 * is copied verbatim between Steve's demo repos and is deliberately generic
 * about layout; editing it here to also know about `web/` would put a
 * repo-specific special case into a file whose whole value is being identical
 * everywhere. These demos also have a uniform layout — always
 * `web/<name>/main.ts` — so almost none of that script's discovery logic
 * applies, and what is left is short.
 *
 * Like `build-all.mjs` this is ONE multi-page vite build rather than a build
 * per demo, so rollup hoists three.js into a shared chunk and a visitor
 * clicking between pages downloads it once. Absolute `base` for the same
 * reason: the entry pages sit under `web/` before being flattened, and
 * absolute asset URLs survive the move.
 *
 * Each demo lands at `dist-web/<name>/`, self-contained apart from the shared
 * chunks in `dist-web/assets/`. To drop a single one into a page elsewhere,
 * iframe that directory.
 */

import { build } from 'vite';
import { readdirSync, readFileSync, existsSync, writeFileSync, rmSync, renameSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'dist-web';
const WEB = path.join(root, 'web');

const repoName = path.basename(root);
const BASE = process.env.BASE ?? `/${repoName}/`;

if (!existsSync(WEB)) {
  console.error(`No web/ directory in ${root}`);
  process.exit(1);
}

// --- Discover -------------------------------------------------------------

const demos = readdirSync(WEB, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('.'))
  .filter((e) => existsSync(path.join(WEB, e.name, 'main.ts')))
  .map((e) => ({ name: e.name, html: path.join(WEB, e.name, 'index.html') }))
  .sort((a, b) => a.name.localeCompare(b.name));

if (!demos.length) {
  console.error(`No demos found under web/ (looked for web/<name>/main.ts)`);
  process.exit(1);
}

// Titles and blurbs live in one place, and that place is the TypeScript the
// dev-server gallery also reads. Parsed rather than imported because this is a
// plain node script with no TS loader, and a second copy of the metadata would
// be one more thing to keep in sync.
const infoSrc = path.join(root, 'src', 'web', 'registry.ts');
const info = {};
{
  const text = readFileSync(infoSrc, 'utf8');
  const body = text.slice(text.indexOf('WEB_INFO'));
  for (const d of demos) {
    const at = body.indexOf(`'${d.name}'`);
    if (at < 0) continue;
    const chunk = body.slice(at, at + 1200);
    const title = /title:\s*'([^']*)'/.exec(chunk);
    const blurb = /blurb:\s*\n?\s*'([^']*)'/.exec(chunk);
    info[d.name] = { title: title?.[1], blurb: blurb?.[1] };
  }
}

console.log(`Building ${demos.length} interactive demos → ${OUT}/ (base ${BASE})\n`);

// --- Entry HTML -----------------------------------------------------------
// Throwaway, and removed in the cleanup below. `viewport-fit=cover` and the
// fixed height are what let the page fill a phone screen under the notch.

const pageHtml = (name, title) => `<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${title ?? name}</title>
  <style>
    html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  </style>
</head>

<body>
  <script type="module" src="./main.ts"></script>
</body>

</html>
`;

for (const d of demos) writeFileSync(d.html, pageHtml(d.name, info[d.name]?.title));
const cleanup = () => {
  for (const d of demos) rmSync(d.html, { force: true });
};

// --- Build ----------------------------------------------------------------

try {
  await build({
    root,
    base: BASE,
    // NOT the repo's vite config. Vite *merges* an inline `rollupOptions.input`
    // with the config file's rather than replacing it, so loading vite.config.ts
    // here silently adds index.html and demo.html as entries — which pulls in
    // src/registry.ts, which globs all 43 talk demos into this bundle. The only
    // things from that config a web build needs are the alias and the asset
    // extensions, so they are restated rather than inherited.
    configFile: false,
    resolve: { alias: { '@': path.join(root, 'src') } },
    assetsInclude: ['**/*.hdr', '**/*.exr'],
    build: {
      outDir: OUT,
      emptyOutDir: true,
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        input: Object.fromEntries(demos.map((d) => [d.name, d.html])),
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
        },
      },
    },
  });
} catch (err) {
  console.error('\n─────────────────────────────────────────────');
  console.error('BUILD FAILED');
  if (err?.id) console.error(`  in: ${path.relative(root, err.id)}`);
  if (err?.loc?.file) console.error(`  at: ${path.relative(root, err.loc.file)}:${err.loc.line}`);
  console.error(`  ${err?.message ?? err}`);
  console.error('─────────────────────────────────────────────\n');
  cleanup();
  process.exit(1);
}
cleanup();

// --- Flatten web/<name>/ to <name>/ ---------------------------------------

const outDir = path.join(root, OUT);
for (const d of demos) {
  const from = path.join(outDir, 'web', d.name);
  const to = path.join(outDir, d.name);
  if (existsSync(from)) {
    rmSync(to, { recursive: true, force: true });
    mkdirSync(path.dirname(to), { recursive: true });
    renameSync(from, to);
  }
}
rmSync(path.join(outDir, 'web'), { recursive: true, force: true });

writeFileSync(path.join(outDir, '.nojekyll'), '');
writeFileSync(path.join(outDir, 'index.html'), gallery(demos, BASE, info));

console.log(`\n✓ ${demos.length} interactive demos → ${OUT}/`);
console.log(`  gallery: ${BASE}`);
console.log(`  a demo:  ${BASE}${demos[0].name}/`);

/** The index, in the deck's own colours rather than the generic one. */
function gallery(list, base, info) {
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
  const cards = list
    .map(
      (d) => `      <a class="card" href="${base}${d.name}/">
        <div class="name">${esc(info[d.name]?.title ?? d.name)}</div>
        <div class="blurb">${esc(info[d.name]?.blurb ?? '')}</div>
      </a>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Interactive</title>
  <style>
    :root { --bg:#000; --bone:#d9d1c2; --ash:#9a9287; --deep:#3d4750; --ochre:#d4a63f; }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 56px 32px 80px; background: var(--bg); color: var(--bone);
      font: 15px/1.6 ui-sans-serif, -apple-system, "Helvetica Neue", sans-serif;
    }
    main { max-width: 780px; margin: 0 auto; }
    h1 { font-size: 24px; font-weight: 600; margin: 0 0 6px; letter-spacing: -0.01em; }
    .lede { color: var(--ash); font-size: 14px; margin: 0 0 36px; }
    a.card {
      display: block; padding: 18px 20px; margin-bottom: 12px;
      background: #0e1214; border: 1px solid var(--deep); border-radius: 8px;
      text-decoration: none; color: inherit;
      transition: border-color 120ms, transform 120ms, background 120ms;
    }
    a.card:hover { border-color: var(--ochre); background: #14191c; transform: translateY(-2px); }
    .card .name { font-weight: 600; margin-bottom: 5px; }
    .card .blurb { color: var(--ash); font-size: 13.5px; }
  </style>
</head>

<body>
  <main>
    <h1>Interactive</h1>
    <p class="lede">Pictures from a talk on the mathematics of rendering, rebuilt as things you can take hold of.</p>
${cards}
  </main>
</body>

</html>
`;
}
