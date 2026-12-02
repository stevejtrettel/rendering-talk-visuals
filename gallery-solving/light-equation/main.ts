/**
 * #8 of the rendering series: the equation L = E + TL.
 *
 * Consolidates demos/beam-bounce (E and TE as rays), demos/apply-t (L and TL,
 * with the probe) and demos/equilibrium-room (guesses, and ?panels=three as
 * the equilibrium guess). Opens on the guesses, stepping on its own.
 *
 * Query: ?view=guesses|apply|bounce, ?guess=dark|lamp|glow|eq, ?step=0..2,
 * ?still (no auto-stepping), ?look=dark.
 */

import '../_shell/beamroom-data';
import { createPage } from '../_shell/plate';
import { modePage, initialFromUrl } from '../_shell/modes';
import { buildGuesses } from './guesses';
import { buildApply } from './apply';
import { buildBounce } from './bounce';

const page = createPage({
  title: 'L = E + TL',
  caption: '',
  stage: { camera: 'ortho', position: [0, 0, 10], target: [0, 0, 0], orthoHeight: 3 },
});
const KEYS = ['bounce', 'apply', 'guesses'] as const;
modePage(
  page,
  [
    { key: 'bounce', label: 'E and TE', build: buildBounce },
    { key: 'apply', label: 'L and TL', build: buildApply },
    { key: 'guesses', label: 'guesses', build: buildGuesses },
  ],
  'guesses',
  { defaultCaption: '' },
).show(initialFromUrl(KEYS, 'guesses'));
page.stage.start();
