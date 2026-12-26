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
import { canvasTrial } from './src/lib/canvas-trial.ts';
import { plainImport } from './src/lib/plain-import.ts';
import { previewStyles } from './src/lib/preview.ts';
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
    // The rules that move the lesson previews of the home page, generated from the lessons' traces
    // as one more stylesheet of that page (HOME-9, P1-139).
    // plainImport keeps the `import()` of a feature script plain (ADR-014, P1-280).
    plugins: [
      previewStyles(() => process.env.SDA_LESSONS_DIR),
      plainImport(),
      // Not live: the canvas trial of #250 (P1-32), only in a build that asks for it.
      ...(process.env.SDA_CANVAS_TRIAL === '1' ? [canvasTrial()] : []),
    ],
    // The site's error text is codes only (P0-84, packages/player/src/errors.ts), in `astro build`
    // and `astro dev` alike: no page reads an error's message, and the sentences are part of the
    // player's size. Node and the tests do not see this define, so they keep every message.
    define: { __SDA_ERROR_CODES_ONLY__: 'true' },
    build: {
      // One shared chunk for everything two or more scripts of a page import: the core and the
      // modules the feature scripts share with it. Without this the bundler cuts the shared code
      // into several chunks, and the size budget (which gzips each file on its own) pays about
      // 650 B for the extra boundaries on every page (P0-84). The core mount is in it too: each page
      // with a player loads the two, and in one file they are about 300 B smaller.
      rolldownOptions: {
        output: {
          advancedChunks: {
            groups: [
              // With it, the short import helper of lib/plain-import.ts, which each hook with an
              // `import()` uses. In a chunk of its own it is one more request for 48 B.
              { name: 'player', test: /src\/player\/mount\.ts$|vite\/preload-helper\.js$/ },
              // Scripts, and the style sheets that the home page and the lesson page share. A cloud
              // page uses the General page as a component, so the two share each style sheet of the
              // page. In one chunk, the home page would get the card styles of the lesson page
              // (P1-306).
              {
                name: 'player',
                test: /\.[cm]?[jt]s$|\/(tokens|motion|fonts|site|player|a11y)\.css$/,
                minShareCount: 2,
              },
            ],
          },
        },
      },
      // 0 keeps every script and stylesheet an external file, however small.
      assetsInlineLimit: 0,
    },
  },
});
