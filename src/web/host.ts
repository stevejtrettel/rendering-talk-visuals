/**
 * Host page for the interactive build: `web.html?w=<folder>`, and the gallery
 * of them when no demo is named.
 *
 * One page for both, because there are only ever a handful of these and a
 * second HTML file to keep in sync is worse than a branch here.
 */

import { allWebDemos } from './registry';
import { C, css } from '../style';

const name = new URLSearchParams(location.search).get('w');
const errEl = document.getElementById('err') as HTMLPreElement;
const demos = allWebDemos();

function fail(msg: string): void {
  errEl.style.display = 'grid';
  errEl.textContent = msg;
  console.error(msg);
}

if (!name) {
  gallery();
} else {
  const entry = demos.find((d) => d.name === name);
  if (!entry) {
    fail(`Unknown demo: "${name}"\n\nAvailable:\n${demos.map((d) => '  ' + d.name).join('\n')}`);
  } else {
    (window as any).__DEMO__ = entry.name;
    entry.load().catch((e) => fail(`Failed to load "${entry.name}":\n\n${e?.stack ?? e}`));
  }
}

/** The index of interactive demos. Deliberately not the talk's gallery. */
function gallery(): void {
  document.title = 'Interactive';
  const style = document.createElement('style');
  style.textContent = `
    body {
      color: ${css(C.bone)}; padding: 56px 32px 80px; height: auto;
      font: 15px/1.6 ui-sans-serif, -apple-system, "Helvetica Neue", sans-serif;
    }
    main { max-width: 780px; margin: 0 auto; }
    h1 { font-size: 24px; font-weight: 600; margin: 0 0 6px; letter-spacing: -0.01em; }
    .lede { color: ${css(C.ash)}; font-size: 14px; margin: 0 0 36px; }
    a.card {
      display: block; padding: 18px 20px; margin-bottom: 12px;
      background: #0e1214; border: 1px solid ${css(C.slateDeep)}; border-radius: 8px;
      text-decoration: none; color: inherit;
      transition: border-color 120ms, transform 120ms, background 120ms;
    }
    a.card:hover { border-color: ${css(C.ochre)}; background: #14191c; transform: translateY(-2px); }
    .card .name { font-weight: 600; margin-bottom: 5px; }
    .card .blurb { color: ${css(C.ash)}; font-size: 13.5px; }
    .card .from {
      margin-top: 9px; color: ${css(C.slateDeep)};
      font: 11px ui-monospace, Menlo, monospace;
    }
  `;
  document.head.appendChild(style);

  const main = document.createElement('main');
  main.innerHTML = '<h1>Interactive</h1>';
  const lede = document.createElement('p');
  lede.className = 'lede';
  lede.textContent =
    'The talk’s pictures, rebuilt as things you can take hold of. Drag what the animation used to move for you.';
  main.append(lede);

  for (const d of demos) {
    const a = document.createElement('a');
    a.className = 'card';
    a.href = `./web.html?w=${encodeURIComponent(d.name)}`;
    const n = document.createElement('div');
    n.className = 'name';
    n.textContent = d.title;
    const b = document.createElement('div');
    b.className = 'blurb';
    b.textContent = d.blurb;
    a.append(n, b);
    if (d.replaces?.length) {
      const f = document.createElement('div');
      f.className = 'from';
      f.textContent = `from ${d.replaces.join(', ')}`;
      a.append(f);
    }
    main.append(a);
  }
  document.body.append(main);
}
