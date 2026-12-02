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
/* global process, URL */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import serviceWorker from './src/sw/integration.ts';
import csp from './src/security/integration.ts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

process.env.SDA_REPO_ROOT ??= here('../../');
const compiled = here('../../target/sdc/lessons/');
process.env.SDA_LESSONS_DIR ??= existsSync(compiled) ? compiled : here('./fixtures/lessons/');

const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  site: process.env.SITE_URL ?? 'http://localhost:4321',
  base: base.endsWith('/') ? base : `${base}/`,
  trailingSlash: 'always',
  output: 'static',
  // The service worker step runs first: the CSP step hashes sw.js and version.json.
  integrations: [serviceWorker(), csp()],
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
