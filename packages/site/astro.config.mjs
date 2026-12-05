// Astro configuration for the static site shell (P0-30).
//
// - Static output only. No adapter, no server, no analytics, no external requests.
// - SITE_URL and BASE_PATH set the site URL and base path; the custom domain arrives in P0-76.
// - Scripts and styles are emitted as external hashed files, never inlined, so the meta CSP of
//   P0-51 can forbid inline script and style without rework. scripts/check-dist.ts fails the
//   build if any page carries an inline script, an inline style or a style attribute.
// - SDA_LESSONS_DIR names the compiled lesson data (P0-20 writes target/sdc/lessons). Until
//   P0-20 lands, the build reads the toy lesson fixture in fixtures/lessons.
// - SDA_REPO_ROOT lets pages read repository files such as docs/disclaimer.md.
// - SDA_ICON_SPRITE is the P0-07 icon sprite as JSON data (#153): LessonPlayer.astro writes it
//   into a data attribute and src/player/mount.ts draws it with DOM calls. It is built here, in
//   plain Node, because the sprite builder reads its sources next to itself, which a bundled page
//   module cannot. Each shape string is one the builder already checked (SHAPES, ROOT_ATTRS).
// - SDA_WASM_DIR names the module bundles of `pnpm wasm:build` (the site's prebuild runs it). A
//   lesson page names its bundle, and src/player/wasm.ts copies it into dist/ (#145).
/* global process, URL */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { ROOT_ATTRS, buildSprite } from '@sda/tokens/icons/build.mjs';
import wasmBundles from './src/player/wasm.ts';
import serviceWorker from './src/sw/integration.ts';
import csp from './src/security/integration.ts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

process.env.SDA_REPO_ROOT ??= here('../../');
const compiled = here('../../target/sdc/lessons/');
process.env.SDA_LESSONS_DIR ??= existsSync(compiled) ? compiled : here('./fixtures/lessons/');
process.env.SDA_WASM_DIR ??= here('../../target/wasm/');

/** The sprite as `{ root, symbols: [[id, title, [[tag, { name: value }]]]] }`. */
function spriteData() {
  const symbols = [
    ...buildSprite().matchAll(/<symbol id="([^"]+)"[^>]*><title>([^<]*)<\/title>(.*?)<\/symbol>/g),
  ].map(([, id, title, body]) => [
    id,
    title,
    [...body.matchAll(/<(\w+) ([^>]*?)\/>/g)].map(([, tag, attrs]) => [
      tag,
      Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])),
    ]),
  ]);
  const root = Object.fromEntries(Object.entries(ROOT_ATTRS).filter(([k]) => k !== 'xmlns'));
  return JSON.stringify({ root, symbols });
}
process.env.SDA_ICON_SPRITE = spriteData();

const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  site: process.env.SITE_URL ?? 'http://localhost:4321',
  base: base.endsWith('/') ? base : `${base}/`,
  trailingSlash: 'always',
  output: 'static',
  // The bundles are copied first, so the worker precaches them; the CSP step hashes everything,
  // sw.js and version.json included, so it runs last.
  integrations: [wasmBundles(), serviceWorker(), csp()],
  build: {
    format: 'directory',
    inlineStylesheets: 'never',
  },
  i18n: {
    locales: ['en'],
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false },
  },
  devToolbar: { enabled: false },
  vite: {
    build: {
      // 0 keeps every script and stylesheet an external file, however small.
      assetsInlineLimit: 0,
    },
  },
});
