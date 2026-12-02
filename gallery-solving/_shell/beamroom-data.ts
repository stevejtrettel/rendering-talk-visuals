/**
 * Import this before anything that imports @/beamroom.
 *
 * src/beamroom.ts fetches beamroom.bin (7.5 MB) beside the page. These pages
 * ship it squeezed instead (build.mjs: 8-bit mantissas, byte planes, gzip,
 * about 2 MB), and this answers that one fetch with the file unsqueezed, so
 * the shared module is used exactly as it is. If the browser cannot
 * decompress, the fetch goes through as asked, 404s, and beamroom.ts traces
 * the room live instead (a few seconds), as it always could.
 */

const HEAD_BYTES = 24 + 8 * 9;
const realFetch = window.fetch.bind(window);

async function unsqueeze(url: URL): Promise<Response> {
  const res = await realFetch(new URL('beamroom.bin.gz', url));
  if (!res.ok || !res.body) return res;
  const buf = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n = (buf.length - HEAD_BYTES) / 4;
  const out = new Uint8Array(buf.length);
  out.set(buf.subarray(0, HEAD_BYTES));
  const planes = buf.subarray(HEAD_BYTES);
  for (let k = 0; k < 4; k++) {
    const plane = planes.subarray(k * n, (k + 1) * n);
    for (let i = 0; i < n; i++) out[HEAD_BYTES + i * 4 + k] = plane[i]!;
  }
  return new Response(out.buffer);
}

if (typeof DecompressionStream !== 'undefined') {
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof URL ? input : typeof input === 'string' ? new URL(input, document.baseURI) : new URL(input.url);
    if (url.pathname.endsWith('/beamroom.bin')) return unsqueeze(url).catch(() => realFetch(input, init));
    return realFetch(input, init);
  }) as typeof fetch;
}

export {};
