// The company's seal (logo.svg) in pieces, so the opening screen can move them one by one.
import { readFileSync } from 'node:fs';

/** The seal is a circle that fills this square. */
export const SIZE = 954;

/** In the order they are drawn in logo.svg, from back to front. */
const ORDER = ['sun', 'peaks', 'peaks', 'earth', 'forest', 'river', 'river', 'eagle', 'words', 'eagle'] as const;
export type Piece = (typeof ORDER)[number];

export function sealPieces() {
  const svg = readFileSync(new URL('logo.svg', import.meta.url), 'utf8');
  const paths = [...svg.matchAll(/<path fill="(#[0-9A-Fa-f]{3,6})" fill-rule="evenodd" d="([^"]+)"\/>/g)].map(([markup, fill, d]) => ({ markup, fill, d }));
  if (paths.length !== ORDER.length) throw new Error(`logo.svg changed: it has ${paths.length} pieces, not ${ORDER.length}. Name them again in seal.ts.`);
  const pieces = {} as Record<Piece, typeof paths>;
  paths.forEach((path, i) => (pieces[ORDER[i]] ??= []).push(path));
  return pieces;
}

/** The eagle's white body, so the sun comes up from behind it and not through it. */
const BODY = 'M16 460C120 370 220 320 350 300C480 292 600 340 690 410L765 450L760 500L640 465L560 462C420 480 300 560 215 680L163 761L80 700L30 600Z';

/** The first picture the app draws (index.html). It is there before any code runs; src/opening.ts sets it going. */
export function openingMarkup() {
  const pieces = sealPieces();
  const layer = (name: Piece, before = '') => `<svg class="op-${name}" viewBox="0 0 ${SIZE} ${SIZE}">${before}${pieces[name].map((path) => path.markup).join('')}</svg>`;
  const land = (['sun', 'peaks', 'earth', 'forest', 'river'] as const).map((name) => layer(name)).join('');
  return `<div id="opening" aria-hidden="true"><div class="op-seal"><div class="op-grow">${layer('words')}<div class="op-land">${land}</div>${layer('eagle', `<path fill="#fff" d="${BODY}"/>`)}</div></div><p class="op-name">Eagles Elite</p></div>`;
}
