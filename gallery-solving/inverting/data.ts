/**
 * The page's shared data for the discretized room: T (built once), solved
 * light fields per source, and the inverse, both from workers started at load.
 */
import { buildT, type SparseT } from '@/discrete-room';

let T: SparseT | null = null;
export const getT = () => (T ??= buildT());

const solver = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const inverter = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let nextId = 1;
const pending = new Map<number, (d: any) => void>();
for (const w of [solver, inverter]) w.onmessage = (e) => pending.get(e.data.id)?.(e.data);

const solved = new Map<string, Promise<{ L: Float64Array[]; ms: number }>>();
/** L = (Id - T)^{-1} E for a source, by Gaussian elimination in a worker; cached. */
export function lightFor(source: 'beam' | 'ray' | 'patch'): Promise<{ L: Float64Array[]; ms: number }> {
  let p = solved.get(source);
  if (!p) {
    const id = nextId++;
    p = new Promise((res) => pending.set(id, (d) => { pending.delete(id); res({ L: d.L, ms: d.ms }); }));
    solver.postMessage({ kind: 'solve', source, id });
    solved.set(source, p);
  }
  return p;
}

let inv: Promise<Float32Array[]> | null = null;
const listeners: ((done: number) => void)[] = [];
/** Progress of the inverse: how many of the three colours are done. */
export const onInverseProgress = (f: (done: number) => void) => listeners.push(f);
export function inverses(): Promise<Float32Array[]> {
  if (!inv) {
    const id = nextId++;
    const parts: Float32Array[] = [];
    inv = new Promise((res) => pending.set(id, (d) => {
      parts[d.c] = d.inv;
      const done = parts.filter(Boolean).length;
      listeners.forEach((f) => f(done));
      if (done === 3) { pending.delete(id); res(parts); }
    }));
    inverter.postMessage({ kind: 'inverse', id });
  }
  return inv;
}
