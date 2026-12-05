// Builds the style guide (P0-08) into dist/styleguide/. The page is hand-written static HTML and
// CSS; the build only (1) puts the icon sprite where the `<!-- sprite -->` marker stands, so the
// page needs no second request and `<use>` works from file:// too, (2) writes the page three
// times: index.html follows the system theme, sheet.html and vault.html force a theme with
// data-theme on the root (ID-19), and (3) copies the stylesheet, the token CSS and the fonts.
// The output is a pure function of the sources.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { buildSprite } from '../icons/build.mjs';

const here = new URL('./', import.meta.url);
const pkg = new URL('../', import.meta.url);
const MARKER = '<!-- sprite -->';

/** The page source with the sprite inlined, for the root attribute `theme` ('' for the system). */
export function buildPage(theme = '') {
  const source = readFileSync(new URL('index.html', here), 'utf8');
  if (source.split(MARKER).length !== 2) throw new Error('index.html must hold one sprite marker');
  const page = source.replace(MARKER, () => buildSprite().trimEnd());
  return theme === ''
    ? page
    : page.replace('<html lang="en">', `<html lang="en" data-theme="${theme}">`);
}

/** Writes the built page and its assets under `out`, a directory URL ending in a slash. */
export function buildStyleguide(out) {
  const dir = new URL('styleguide/', out);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('index.html', dir), buildPage());
  writeFileSync(new URL('sheet.html', dir), buildPage('sheet'));
  writeFileSync(new URL('vault.html', dir), buildPage('vault'));
  cpSync(new URL('styleguide.css', here), new URL('styleguide.css', dir));
  cpSync(new URL('src/', pkg), new URL('src/', out), { recursive: true });
  cpSync(new URL('fonts/', pkg), new URL('fonts/', out), { recursive: true });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildStyleguide(new URL('dist/', pkg));
  process.stdout.write('styleguide: wrote dist/styleguide/\n');
}
