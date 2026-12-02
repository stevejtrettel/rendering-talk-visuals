// Bake the gallery's slim beam-room data: node gallery-part1/_shell/bake.mjs
// -> gallery-part1/_data/beamroom-eq.bin (see beambake.ts). Writes nothing else.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(HERE, '..', '_data', '.bake', 'beambake.mjs');
await build({ entryPoints: [path.join(HERE, 'beambake.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'warning' });
const { traceEq, packEq } = await import(pathToFileURL(out).href);
const t0 = Date.now();
const buf = packEq(traceEq());
const file = path.join(HERE, '..', '_data', 'beamroom-eq.bin');
writeFileSync(file, Buffer.from(buf));
console.log(`beamroom-eq.bin: traced 4 lamps in ${Date.now() - t0} ms, ${(buf.byteLength / 1e6).toFixed(2)} MB`);
