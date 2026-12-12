// The player's JavaScript is split by page and feature (P0-84, docs/budgets.md). The size itself
// is `pnpm budget:size` on the built site; these tests pin the structure that makes it small:
// the core mount knows nothing of the features, each feature is a plain script that a component
// emits only where the page uses it, and nothing is loaded with `import()`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const code = (path: string): string => read(path).replace(/^\s*\/\/.*$/gm, '');

void test('the core mount imports no feature: no re-run, seed, fragment, deck or compare', () => {
  const source = code('../src/player/mount.ts');
  for (const name of [
    'rerunLesson',
    'WasmLoader',
    'mountCompare',
    'mountFaultDeck',
    'parseFragment',
    'formatFragment',
    'mountSeedControl',
    './seed.ts',
    './rerun.ts',
    './compare.ts',
  ]) {
    assert.ok(!source.includes(name), name);
  }
  // Deep imports only: no barrel, so the package's one side effect is not pulled in by accident.
  for (const [, from] of source.matchAll(/from '(@sda\/player[^']*)'/g)) {
    assert.ok(['@sda/player/element', '@sda/player/card', '@sda/player/core'].includes(from ?? ''));
  }
  assert.ok(!/from '@sda\/player'/.test(source));
  for (const file of ['hero.ts', 'seed.ts', 'rerun.ts', 'compare.ts']) {
    assert.ok(!/from '@sda\/player'/.test(code(`../src/player/${file}`)), file);
  }
});

void test('no page script and no component loads code with import()', () => {
  for (const file of [
    '../src/player/mount.ts',
    '../src/player/rerun.ts',
    '../src/player/compare.ts',
    '../src/player/no-rerun.ts',
    '../src/player/hero.ts',
    '../src/scripts/shell.ts',
    '../src/components/RerunScript.astro',
    '../src/components/CompareScript.astro',
    '../src/components/NoRerunScript.astro',
    '../src/components/MountScript.astro',
    '../src/components/LessonPlayer.astro',
    '../src/layouts/Base.astro',
  ]) {
    assert.doesNotMatch(code(file), /\bimport\s*\(/, file);
  }
});

void test('each feature script is emitted only where the page uses the feature', () => {
  const page = read('../src/components/LessonPlayer.astro');
  // The core script comes first: scripts run in document order, so no feature delays the first frame.
  assert.match(page, /<MountScript \/>\n\{wasm && <RerunScript \/>\}/);
  assert.match(read('../src/components/MountScript.astro'), /import '..\/player\/mount\.ts';/);
  assert.doesNotMatch(page, /<script/);
  assert.match(page, /\{wasm && <RerunScript \/>\}/);
  assert.match(page, /\{seed === true && !wasm && <NoRerunScript \/>\}/);
  assert.match(page, /\{data\.compare && <CompareScript \/>\}/);
  const scripts: readonly (readonly [string, string])[] = [
    ['RerunScript', 'rerun'],
    ['CompareScript', 'compare'],
    ['NoRerunScript', 'no-rerun'],
  ];
  for (const [component, script] of scripts) {
    const source = read(`../src/components/${component}.astro`);
    assert.match(source, new RegExp(`<script>\\s+import '../player/${script}\\.ts';\\s+</script>`));
    assert.ok(!source.includes('<div') && !source.includes('<p'), `${component} has no markup`);
  }
});

void test('the shell is one module script, and the theme init stays a classic head script', () => {
  const base = read('../src/layouts/Base.astro');
  assert.match(base, /<script is:inline src=\{themeInit\}><\/script>/);
  const shell = code('../src/scripts/shell.ts');
  for (const part of ["'./theme-switch.ts'", 'watchOnline', 'startServiceWorker']) {
    assert.ok(shell.includes(part), part);
  }
  for (const name of ['ThemeSwitch', 'OfflineIndicator']) {
    assert.doesNotMatch(read(`../src/components/${name}.astro`), /<script/, name);
  }
  assert.equal([...read('../src/components/UpdatePrompt.astro').matchAll(/<script/g)].length, 1);
});

/** Runs no-rerun.ts against fake globals, once per case (a query string makes a fresh module). */
async function runStub(hash: string, ready: boolean) {
  const listeners: (() => void)[] = [];
  const note = {
    textContent: '',
    dataset: { msgNoRerun: 'This lesson cannot be re-run.' },
  };
  const g = globalThis as Record<string, unknown>;
  const saved = {
    document: g['document'],
    location: g['location'],
    addEventListener: g['addEventListener'],
  };
  g['document'] = {
    querySelector: (selector: string) =>
      ready && selector === '[data-state="ready"] > [data-player-notice]' ? note : null,
  };
  g['location'] = { hash };
  g['addEventListener'] = (_type: string, listener: () => void) => listeners.push(listener);
  try {
    await import(`../src/player/no-rerun.ts?case=${hash}-${String(ready)}`);
  } finally {
    Object.assign(g, saved);
  }
  return { note, listeners };
}

void test('a page that cannot re-run says so for a link that carries a run, and only then', async () => {
  assert.equal(
    (await runStub('#v=1&seed=43', true)).note.textContent,
    'This lesson cannot be re-run.',
  );
  assert.equal((await runStub('#step-reply', true)).note.textContent, '');
  assert.equal((await runStub('', true)).note.textContent, '');
  // A mount that failed to load shows nothing.
  assert.equal((await runStub('#v=1&seed=43', false)).note.textContent, '');
  // And it listens for a link pasted into the same tab.
  assert.equal((await runStub('#v=1', true)).listeners.length, 1);
});
