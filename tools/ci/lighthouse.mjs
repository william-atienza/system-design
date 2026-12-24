#!/usr/bin/env node
// Lighthouse scores of the built site (P0-97, docs/ci.md): the home page and lesson B1, phone
// preset, in the pinned Playwright Chromium. The site is served on the loopback address, and the
// browser can reach nothing else. The median of three runs of each score must reach its line.
//
// Usage: node tools/ci/lighthouse.mjs [dist-dir]   (default packages/site/dist, built first)
// Environment: E2E_CHROMIUM (a browser to use), LIGHTHOUSE_PORT (site port, default 4325).
//
// No data leaves the machine. This script uses the Node API of Lighthouse, and error reporting
// (Sentry) starts only in the command line tool. The flag below keeps it off as well.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINES, PAGES, RUNS, externalRequests, judge } from './lighthouse-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = resolve(process.argv[2] ?? join(root, 'packages', 'site', 'dist'));
const port = Number(process.env['LIGHTHOUSE_PORT'] ?? 4325);
const origin = `http://127.0.0.1:${port}`;

const missing = PAGES.filter((page) => !existsSync(join(dist, page.path, 'index.html')));
if (missing.length > 0) {
  console.error(`lighthouse: ${dist} has no ${missing.map((p) => p.path).join(', ')}; build first`);
  process.exit(2);
}

const { default: lighthouse } = await import('lighthouse');
// @playwright/test is a dependency of the site package, so the browser is the one of the e2e suite.
const { chromium } = createRequire(join(root, 'packages', 'site', 'package.json'))(
  '@playwright/test',
);

/** A port that nothing listens on now. */
const freePort = () =>
  new Promise((done, fail) => {
    const probe = createServer();
    probe.on('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => done(free));
    });
  });

async function waitFor(url) {
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // The server is not up yet.
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no answer from ${url}`);
}

const server = spawn(
  process.execPath,
  [join(root, 'tools', 'budget', 'serve.mjs'), dist, String(port), 'gzip'],
  { stdio: 'inherit' },
);
let failed = false;
try {
  // A port in use would end our server and leave another site to measure.
  await new Promise((r) => setTimeout(r, 300));
  if (server.exitCode !== null) throw new Error(`the site server did not start on port ${port}`);
  await waitFor(`${origin}/`);

  const rows = [];
  for (const page of PAGES) {
    const runs = [];
    for (let run = 1; run <= RUNS; run += 1) {
      // One new browser for each run, so no cache or storage passes between runs.
      const debugPort = await freePort();
      const browser = await chromium.launch({
        ...(process.env['E2E_CHROMIUM'] ? { executablePath: process.env['E2E_CHROMIUM'] } : {}),
        args: [
          `--remote-debugging-port=${debugPort}`,
          // Every host name and address except the loopback address fails to resolve.
          '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
          '--no-proxy-server',
          '--disable-background-networking',
        ],
      });
      try {
        const result = await lighthouse(`${origin}${page.path}`, {
          port: debugPort,
          logLevel: 'error',
          output: 'json',
          enableErrorReporting: false,
          onlyCategories: Object.keys(LINES),
          // The default settings of Lighthouse are its phone preset.
        });
        const lhr = result?.lhr;
        if (!lhr) throw new Error(`${page.name}: Lighthouse gave no result`);
        if (lhr.runtimeError) throw new Error(`${page.name}: ${lhr.runtimeError.message}`);
        if (lhr.configSettings.formFactor !== 'mobile') throw new Error('not the phone preset');
        const external = externalRequests(lhr, origin);
        if (external.length > 0) {
          throw new Error(`${page.name}: requests to other origins: ${external.join(', ')}`);
        }
        runs.push(lhr);
      } finally {
        await browser.close();
      }
    }
    rows.push(...judge(page.name, runs));
  }

  const table = [
    '| Page | Category | Runs | Median | Line | Verdict |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| ${r.page} | ${r.category} | ${r.scores.join(', ')} | ${r.median} | ${r.line} | ${r.pass ? 'pass' : 'FAIL'} |`,
    ),
  ].join('\n');
  console.log(table);
  for (const row of rows.filter((r) => r.below.length > 0)) {
    console.log(`\n${row.page}, ${row.category}, audits below 1:`);
    for (const audit of row.below) console.log(`  ${audit}`);
  }
  if (process.env['GITHUB_STEP_SUMMARY']) {
    appendFileSync(process.env['GITHUB_STEP_SUMMARY'], `${table}\n`);
  }
  failed = rows.some((r) => !r.pass);
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
