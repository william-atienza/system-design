// Playwright configuration (P0-43). `pnpm e2e` runs the specs in e2e/a11y against the built static
// site, served from packages/site/dist (or E2E_DIST) by tools/preview/serve.sh on the loopback
// address. Build it first: `tools/preview/build-site.sh preview`, or download the CI `site-preview`
// artefact. The suite blocks every request that leaves the local origin (e2e/support/fixtures.ts).
//
// Slice 1 covers axe on every built page. The visual baselines, colour-vision runs and the
// CSS-text tests join in slice 2. e2e/security (the CSP and the verified WASM load, #145) runs on
// the same server. The spec under e2e/sw needs a two-build server and is not part of this run yet.
import { defineConfig } from '@playwright/test';

const PORT = process.env['E2E_PORT'] ?? '4321';
const DIST = process.env['E2E_DIST'] ?? 'packages/site/dist';

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['a11y/**/*.spec.ts', 'security/**/*.spec.ts'],
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'en-US',
    // The worker would fetch outside the page's own requests; blocking it keeps the external-request
    // assertion complete.
    serviceWorkers: 'block',
    viewport: { width: 1200, height: 800 },
    // Local runs can point at a browser that is already installed; CI installs the pinned one.
    launchOptions: process.env['E2E_CHROMIUM']
      ? { executablePath: process.env['E2E_CHROMIUM'] }
      : {},
  },
  webServer: {
    command: `tools/preview/serve.sh ${DIST} ${PORT}`,
    cwd: '../..',
    url: `http://127.0.0.1:${PORT}/build.json`,
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'ignore',
    stderr: 'ignore',
  },
});
