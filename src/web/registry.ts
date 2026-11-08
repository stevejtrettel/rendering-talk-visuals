/**
 * Demo discovery for the web build, mirroring `src/registry.ts` for `demos/`.
 *
 * Kept separate rather than merged into that file because the two sets are
 * different things: `demos/` is 43 one-shot clips for a deck, `web/` is a
 * handful of interactive pages meant to stand alone on a website. They share
 * source but not an index, and a visitor to one should never be shown the
 * other.
 */

export interface WebInfo {
  title: string;
  /** One line for the gallery card. */
  blurb: string;
  /** Which of the talk's demos this page absorbs — the consolidation, recorded. */
  replaces?: string[];
}

export const WEB_INFO: Record<string, WebInfo> = {
  'spectra-and-metamers': {
    title: 'Spectra, Metamers and the Eye',
    blurb:
      'Draw a spectrum and watch three numbers come out of it. Then walk the fibre: a curve that changes shape completely while the colour does not move at all, until you change the lamp.',
    replaces: ['pixel-response', 'metamerism'],
  },
};

export interface WebEntry extends WebInfo {
  name: string;
  load: () => Promise<unknown>;
}

export function allWebDemos(): WebEntry[] {
  const mods = import.meta.glob('../../web/*/main.ts');
  return Object.entries(mods)
    .map(([path, load]) => {
      const name = path.split('/')[3];
      const info = WEB_INFO[name];
      return {
        name,
        load,
        title: info?.title ?? name,
        blurb: info?.blurb ?? '',
        replaces: info?.replaces,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
