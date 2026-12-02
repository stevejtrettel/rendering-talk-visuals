/**
 * The heavy linear algebra of the discretized room, off the page's thread:
 * (Id - T) L = E solved by Gaussian elimination (about a second a colour), and
 * (Id - T)^{-1} by Gauss-Jordan (a few seconds a colour). The talk baked the
 * inverse into a 22.5 MB file; here it is computed in the visitor's browser
 * instead, with src/discrete-room.ts's own routines, and sent back as Float32
 * (as the baked file stored it).
 */
import { buildT, sourceE, solve, inverse } from '@/discrete-room';

const T = buildT();
self.onmessage = (e: MessageEvent) => {
  const m = e.data as { kind: 'solve'; source: 'beam' | 'ray' | 'patch'; id: number } | { kind: 'inverse'; id: number };
  if (m.kind === 'solve') {
    const E = sourceE(m.source);
    const t0 = performance.now();
    const L = [0, 1, 2].map((c) => solve(T, c, E[c]!));
    const ms = performance.now() - t0;
    (self as unknown as Worker).postMessage({ id: m.id, L, ms }, L.map((x) => x.buffer));
  } else {
    for (let c = 0; c < 3; c++) {
      const inv = Float32Array.from(inverse(T, c));
      (self as unknown as Worker).postMessage({ id: m.id, c, inv }, [inv.buffer]);
    }
  }
};
