// Playwright configuration of the performance budgets (P0-41 slice 2, `pnpm budget:perf`,
// docs/budgets.md). It runs e2e/perf against the built site, served from packages/site/dist (or
// PERF_DIST) on the loopback address. One worker and no parallel specs, so one measurement never
// competes with another for the CPU. Build first: `pnpm --filter site build`, `pnpm wasm:build`.
import { defineConfig } from '@playwright/test';

const PORT = process.env['PERF_PORT'] ?? '4322';
const DIST = process.env['PERF_DIST'] ?? 'packages/site/dist';

export default defineConfig({
  testDir: 'e2e/perf',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env['CI']),
  retries: 0,
  // A budget that fails once is a failing budget: no retry (P0-41: a flaky budget is a failure).
  reporter: [['list']],
  timeout: 240_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'en-US',
    serviceWorkers: 'block',
    // A fixed viewport and motion setting for every measurement.
    viewport: { width: 1200, height: 800 },
    reducedMotion: 'no-preference',
    launchOptions: process.env['E2E_CHROMIUM']
      ? { executablePath: process.env['E2E_CHROMIUM'] }
      : {},
  },
  webServer: {
    command: `node tools/budget/serve.mjs ${DIST} ${PORT}`,
    cwd: '../..',
    url: `http://127.0.0.1:${PORT}/en/`,
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
