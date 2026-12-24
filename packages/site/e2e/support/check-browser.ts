// The first step of tools/visual/renew.sh: state the system and the browser, and stop if CI has a
// different one. The baselines must come from the system of the `e2e` job (docs/visual-testing.md).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

/** The system of the `e2e` job in .github/workflows/ci.yml (`runs-on: ubuntu-24.04`). */
const SYSTEM = 'ubuntu 24.04';

/** The browser version that the pinned Playwright installs. Only its own packages can find it. */
function pinnedVersion(): string {
  const require = ['@playwright/test/package.json', 'playwright/package.json'].reduce(
    (from, name) => createRequire(from.resolve(name)),
    createRequire(import.meta.url),
  );
  const core = createRequire(require.resolve('playwright-core/package.json'));
  const { browsers } = core('./browsers.json') as {
    browsers: { name: string; browserVersion?: string }[];
  };
  const version = browsers.find((b) => b.name === 'chromium-headless-shell')?.browserVersion;
  if (!version) throw new Error('the pinned Playwright names no version of its browser');
  return version;
}

/** The name and version of this system, for example `ubuntu 24.04`. */
function system(): string {
  if (process.platform !== 'linux') return process.platform;
  const file = readFileSync('/etc/os-release', 'utf8');
  const field = (name: string) => new RegExp(`^${name}="?([^"\n]*)`, 'm').exec(file)?.[1] ?? '';
  return `${field('ID')} ${field('VERSION_ID')}`;
}

const executablePath = process.env['E2E_CHROMIUM'];
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const version = browser.version();
await browser.close();

const pinned = pinnedVersion();
const here = system();
console.log(`system:  ${here} (CI: ${SYSTEM})`);
console.log(`browser: ${version} (CI: ${pinned})`);

const major = (v: string) => v.split('.')[0];
const errors = [
  ...(here === SYSTEM ? [] : [`the system must be ${SYSTEM}`]),
  ...(major(version) === major(pinned)
    ? []
    : [`the major version of the browser must be ${String(major(pinned))}`]),
];
for (const error of errors) console.error(`error: ${error}`);
if (errors.length > 0) process.exitCode = 1;
