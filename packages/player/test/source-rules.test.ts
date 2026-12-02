// Rules the definition of done states for packages/player/src: no timer, no animation frame,
// no HTML sink, no inline style, no storage and nothing bound on the host page. ESLint covers
// most of them too; this test makes the whole list one failing check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const path = join(dir, d.name);
    if (d.isDirectory()) return d.name === 'generated' ? [] : files(path);
    return d.name.endsWith('.ts') && !d.name.endsWith('.test.ts') ? [path] : [];
  });
}

/** Source text without comments, so a rule may be named in a comment. */
function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

const BANNED: [string, RegExp][] = [
  ['timer', /\b(setTimeout|setInterval|setImmediate|requestIdleCallback)\b/],
  ['animation frame', /\brequestAnimationFrame\b/],
  ['HTML sink', /\b(innerHTML|outerHTML|insertAdjacentHTML|srcdoc)\b|document\.write/],
  ['inline style', /\.style\b|style=|<style/],
  ['storage', /\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/],
  [
    'host binding',
    /\b(document|window|globalThis|self|top|parent)\.addEventListener\b|\bwindow\b|\bonmessage\b/,
  ],
  ['eval', /\beval\(|new Function\(/],
  ['float money', /\bparseFloat\(|\btoFixed\(/],
];

void test('packages/player/src holds none of the banned constructs', () => {
  const list = files(src);
  assert.ok(list.length > 10);
  const hits: string[] = [];
  for (const path of list) {
    const text = code(path);
    for (const [rule, re] of BANNED) {
      if (re.test(text)) hits.push(`${path}: ${rule}`);
    }
  }
  assert.deepEqual(hits, []);
});
